import {
  appVersion,
  backupSchemaVersion,
} from "../../../packages/domain/version";
import { useLocation } from "react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import type { Session } from "../../../packages/domain";
import { api, queries, Failure, requestSignal } from "./api";
import i18n from "../../../packages/i18n";
import { ErrorBox } from "./Forms";
type Entry = {
  id: string;
  resource_type: string;
  resource_id: string;
  timestamp: number;
  action: string;
  before_json: string | null;
  after_json: string | null;
  deleted_at: number;
  expires_at: number;
  version: number;
};
export async function reconfirm(s: Session, message: string) {
  const passcode = await new Promise<string>((resolve) => {
    const dialog = document.createElement("dialog"),
      form = document.createElement("form"),
      input = document.createElement("input"),
      label = document.createElement("label"),
      button = document.createElement("button"),
      cancel = document.createElement("button");
    label.textContent = message;
    input.type = "password";
    input.autocomplete = "current-password";
    label.append(input);
    button.textContent = i18n.t("submitConfirm");
    cancel.textContent = i18n.t("cancel");
    const signal = requestSignal();
    const dismiss = () => dialog.close();
    signal.addEventListener("abort", dismiss, { once: true });
    cancel.type = "button";
    cancel.onclick = () => dialog.close();
    form.onsubmit = (e) => {
      e.preventDefault();
      resolve(input.value);
      dialog.close();
    };
    dialog.onclose = () => {
      signal.removeEventListener("abort", dismiss);
      input.value = "";
      dialog.remove();
      resolve("");
    };
    form.append(label, button, cancel);
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
  });
  if (!passcode) return false;
  await api("auth/reconfirm", s, { passcode });
  return true;
}
export default function Records({ s }: { s: Session }) {
  const { t, i18n } = useTranslation(),
    { pathname } = useLocation(),
    [trash, show] = useState(pathname === "/admin/trash"),
    [offset, page] = useState(0),
    [type, filter] = useState(""),
    [action, choose] = useState(""),
    [from, date] = useState(""),
    [err, fail] = useState<unknown>(),
    [busy, wait] = useState(false);
  const [picked, mark] = useState<string[]>([]),
    [progress, tally] = useState("");
  const path =
    "admin/" +
    (trash ? "trash" : "audit") +
    "?offset=" +
    offset +
    "&type=" +
    type +
    "&action=" +
    action +
    "&from=" +
    (Date.parse(from) || 0);
  const rows = useQuery({
    queryKey: [path],
    queryFn: () => api<Entry[]>(path, s),
  });
  const usage = useQuery({
    queryKey: ["capacity"],
    queryFn: () =>
      api<{ state: string; count: number; bytes: number }[]>(
        "admin/capacity",
        s,
      ),
  });
  const when = (n: number) => new Date(n).toLocaleString(i18n.language);
  async function run(op: () => Promise<unknown>) {
    wait(true);
    fail(null);
    try {
      await op();
      await queries.invalidateQueries();
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  const selected = rows.data?.filter((r) => picked.includes(r.id)) ?? [];
  async function purgeSelected() {
    if (
      !selected.length ||
      !confirm(
        t("batchNotice") +
          "\n" +
          selected
            .map((r) => t(r.resource_type) + " · " + r.resource_id)
            .join("\n"),
      )
    )
      return;
    if (!(await reconfirm(s, t("RECONFIRM")))) return;
    let count = 0;
    tally("0 / " + selected.length);
    try {
      for (const row of selected) {
        await writeEntry(row, true);
        mark((old) => old.filter((id) => id !== row.id));
        tally(++count + " / " + selected.length);
      }
    } finally {
      await rows.refetch();
    }
  }
  async function restore(r: Entry, purge: boolean) {
    if (!confirm(t(purge ? "purgeNote" : "recover") + " · " + r.resource_id))
      return;
    if (purge && !(await reconfirm(s, t("RECONFIRM")))) return;
    await writeEntry(r, purge);
    mark((old) => old.filter((id) => id !== r.id));
  }
  async function writeEntry(r: Entry, purge: boolean) {
    await api(
      "admin/trash/" + r.id,
      s,
      { confirm: r.resource_id },
      purge ? "DELETE" : "POST",
      r.version,
      crypto.randomUUID(),
    );
  }
  async function rewind(r: Entry) {
    const prefix =
      r.resource_type === "person"
        ? "people"
        : r.resource_type === "relation"
          ? "relationships"
          : "memories";
    const path = prefix + "/" + r.resource_id;
    const current = await api<{ version: number }>(path, s);
    const { id: _id, version: _v, ...before } = JSON.parse(r.before_json!);
    if (
      !confirm(
        JSON.stringify(current, null, 2) +
          "\n ↓ \n" +
          JSON.stringify(before, null, 2),
      )
    )
      return;
    if (prefix === "people") {
      before.unknown = !before.givenNames && !before.surname;
      for (const key of Object.keys(current))
        if (!(key in before) && !["id", "version"].includes(key))
          before[key] = null;
    }
    if (!current.version) throw new Failure("VERSION_CONFLICT");
    await api(path, s, before, "PATCH", current.version, crypto.randomUUID());
  }
  return (
    <>
      <h1>
        {t(
          pathname === "/admin/maintenance"
            ? "capacity"
            : trash
              ? "trash"
              : "audit",
        )}
      </h1>
      {pathname !== "/admin/maintenance" && (
        <>
          <div className="actions">
            <button
              onClick={() => {
                mark([]);
                tally("");
                show(!trash);
                page(0);
              }}
            >
              {t(trash ? "audit" : "trash")}
            </button>
            {!trash && (
              <>
                <select
                  aria-label={t("audit")}
                  value={type}
                  onChange={(e) => {
                    filter(e.target.value);
                    page(0);
                  }}
                >
                  {[
                    "",
                    "person",
                    "relation",
                    "media",
                    "story",
                    "event",
                    "settings",
                    "override",
                  ].map((k) => (
                    <option key={k} value={k}>
                      {t(k || "all")}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("edit")}
                  value={action}
                  onChange={(e) => {
                    choose(e.target.value);
                    page(0);
                  }}
                >
                  {["", "create", "update", "delete", "upgrade", "restore"].map(
                    (k) => (
                      <option key={k} value={k}>
                        {t(k || "all")}
                      </option>
                    ),
                  )}
                </select>
                <input
                  type="date"
                  aria-label={t("date")}
                  value={from}
                  onChange={(e) => {
                    date(e.target.value);
                    page(0);
                  }}
                />
              </>
            )}
          </div>
          <ErrorBox error={err || rows.error || usage.error} />
          {trash && (
            <div className="actions">
              <button
                disabled={busy || !selected.length}
                onClick={() => run(purgeSelected)}
              >
                {t("batchPurge")} · {selected.length}
              </button>
              {progress && (
                <span role="status">
                  {t("batchProgress")} · {progress}
                </span>
              )}
            </div>
          )}
          {rows.data?.length === 0 && <p>{t("emptyList")}</p>}
          {rows.data?.map((r) => (
            <details key={r.id} className="panel">
              <summary>
                {when(r.timestamp || r.deleted_at)} · {t(r.resource_type)} ·{" "}
                {t(trash ? "delete" : r.action)} · {r.resource_id.slice(-6)}
              </summary>
              {trash ? (
                <>
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={picked.includes(r.id)}
                      onChange={(e) => {
                        mark(
                          e.target.checked
                            ? [...picked, r.id]
                            : picked.filter((id) => id !== r.id),
                        );
                        tally("");
                      }}
                    />
                    {t("selectPurge")} · {r.resource_id}
                  </label>
                  <p>
                    {t("expiry")} {when(r.expires_at)}
                  </p>
                  <button
                    disabled={busy}
                    onClick={() => run(() => restore(r, false))}
                  >
                    {t("recover")}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => run(() => restore(r, true))}
                  >
                    {t("purge")}
                  </button>
                </>
              ) : (
                <>
                  <pre>
                    {JSON.stringify(
                      {
                        ...r,
                        before_json: JSON.parse(r.before_json ?? "null"),
                        after_json: JSON.parse(r.after_json ?? "null"),
                      },
                      null,
                      2,
                    )}
                  </pre>
                  {r.action === "update" &&
                    r.before_json &&
                    ["person", "story", "event", "media", "relation"].includes(
                      r.resource_type,
                    ) &&
                    !r.before_json.includes('"deleted":true') && (
                      <button
                        disabled={busy}
                        onClick={() => run(() => rewind(r))}
                      >
                        {t("rewind")}
                      </button>
                    )}
                </>
              )}
            </details>
          ))}
          <div className="actions">
            <button
              disabled={busy || !offset}
              onClick={() => {
                mark([]);
                tally("");
                page(offset - 25);
              }}
            >
              {t("back")}
            </button>
            <button
              disabled={busy || rows.data?.length !== 25}
              onClick={() => {
                mark([]);
                tally("");
                page(offset + 25);
              }}
            >
              {t("next")}
            </button>
          </div>
        </>
      )}
      {pathname === "/admin/maintenance" && (
        <ErrorBox error={err || usage.error} />
      )}
      {pathname !== "/admin/maintenance" && <h2>{t("capacity")}</h2>}
      {(usage.data?.reduce((a, r) => a + r.bytes, 0) ?? 0) >= 6400000000 && (
        <p role="alert">{t("platformWarn")}</p>
      )}
      <p>
        FamilyRoots {appVersion} · Schema {backupSchemaVersion}
      </p>
      <p>{t("backupReminder")}</p>
      <p>{usage.data?.reduce((a, r) => a + r.bytes, 0)} / 8,000,000,000 B</p>
      <button
        disabled={busy}
        onClick={() =>
          run(async () => {
            if (await reconfirm(s, t("RECONFIRM")))
              await api("admin/cleanup", s, { confirm: true });
          })
        }
      >
        {t("maintenance")}
      </button>
    </>
  );
}
