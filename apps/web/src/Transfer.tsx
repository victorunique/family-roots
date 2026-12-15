import { displayName } from "../../../packages/domain/graph";
import {
  appVersion,
  backupSchemaVersion,
} from "../../../packages/domain/version";
import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import {
  blank,
  names,
  counts,
  validateData,
  check,
  type Row,
} from "../../../packages/exchange/model";
import {
  mergeData,
  conflicts,
  type Choices,
} from "../../../packages/exchange/merge";
import { pack, unpack } from "../../../packages/exchange/archive";
import { exportGed, importGed } from "../../../packages/exchange/gedcom";
import { type Session } from "../../../packages/domain";
import { api, Failure, requestSignal } from "./api";
import { ErrorBox } from "./Forms";
import { download } from "./Export";
import { reconfirm } from "./Records";
export async function collect(s: Session) {
  const d = blank();
  let revision = "";
  for (const t of names) {
    for (;;) {
      const res = await api<{ revision: string; rows: Row[] }>(
        "admin/backup?table=" +
          t +
          (revision ? "&revision=" + revision + "&offset=" + d[t].length : ""),
        s,
      );
      revision = res.revision;
      d[t].push(...res.rows);
      if (res.rows.length < 100) break;
    }
  }
  return {
    d,
    revision,
    read: async (id: string) => {
      const response = await fetch(
        "/api/v1/admin/backup/" + id + "?revision=" + revision,
        {
          signal: requestSignal(),
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      if (!response.ok) throw new Failure("SNAPSHOT_CHANGED");
      return response.blob();
    },
  };
}
type Source = Awaited<ReturnType<typeof collect>>;
export function combine(
  current: Source,
  incoming: Omit<Source, "revision">,
  merge: boolean,
  choices: Choices = {},
) {
  return {
    d: mergeData(current.d, incoming.d, merge, choices),
    revision: current.revision,
    read: (id: string) =>
      incoming.d.objects.some((r) => r.id === id)
        ? incoming.read(id)
        : current.read(id),
  };
}
export function chunks(rows: Row[]) {
  const batches: Row[][] = [];
  let size = 0;
  for (const row of rows) {
    const n = new TextEncoder().encode(JSON.stringify(row)).length + 1;
    check(n <= 64000);
    if (!size || size + n > 64000 || batches.at(-1)!.length === 100) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1)!.push(row);
    size += n;
  }
  return batches;
}
export async function restore(
  s: Session,
  src: Source,
  job: string,
  progress: (value: string) => void,
  cancelled: () => boolean,
) {
  let seq = 0;
  for (const name of names) {
    for (const rows of chunks(src.d[name])) {
      if (cancelled()) throw new Failure("RESULT_UNKNOWN");
      progress(name + " · " + seq);
      await api("admin/import/" + job + "/rows?seq=" + seq++, s, {
        name,
        rows,
      });
    }
  }
  for (const file of src.d.objects) {
    if (cancelled()) throw new Failure("RESULT_UNKNOWN");
    progress("media · " + seq);
    const data = await src.read(String(file.id));
    await api(
      "admin/import/file/" + job + "/" + file.id + "?seq=" + seq++,
      s,
      data.slice(0, data.size, String(file.mime)),
    );
  }
  if (cancelled()) throw new Failure("RESULT_UNKNOWN");
  await api(
    "admin/import/" + job + "/commit",
    s,
    { confirm: job, seq },
    "POST",
    undefined,
    crypto.randomUUID(),
  );
  window.dispatchEvent(new Event("expired"));
}
export default function Transfer({
  s,
  empty = false,
}: {
  s: Session;
  empty?: boolean;
}) {
  const { pathname } = useLocation(),
    exportOnly = pathname === "/admin/data/export",
    importOnly = pathname.startsWith("/admin/data/import");
  const { t, i18n } = useTranslation(),
    [busy, wait] = useState(false),
    [status, info] = useState(""),
    [error, fail] = useState<unknown>(),
    [warnings, report] = useState<string[]>([]),
    [previewStats, setPreview] = useState(""),
    [result, set] = useState<{ name: string; blob: Blob }[]>([]),
    [source, setSource] = useState<Source>(),
    [pending, reviewConflicts] = useState<{
      current: Source;
      incoming: Awaited<ReturnType<typeof unpack>>;
      rows: ReturnType<typeof conflicts>;
    }>(),
    [choices, choose] = useState<Choices>({}),
    [mode, change] = useState("replaceTree"),
    [job, remember] = useState("");
  const label = (row: Row) =>
    displayName(
      {
        givenNames: String(row.given_names ?? ""),
        surname: String(row.surname ?? ""),
      },
      i18n.language,
    ) || t("relative");
  const [copies, list] = useState<
    {
      id: string;
      state: string;
      resumable: number;
      personSchema?: number;
      created_at: number;
      seq: number;
    }[]
  >([]);
  function review(data?: Source) {
    reviewConflicts(undefined);
    choose({});
    setSource(data);
  }
  async function refresh() {
    list(await api<typeof copies>("admin/copies", s));
  }
  useEffect(() => {
    void refresh().catch(fail);
  }, [s]);
  const input = useRef<HTMLInputElement>(null),
    stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  async function run(op: () => Promise<void>) {
    fail(null);
    info("");
    wait(true);
    stop.current = false;
    try {
      await op();
      info(t("done"));
    } catch (e) {
      if (e instanceof Error && /^GEDCOM #\d+$/.test(e.message))
        report([e.message]);
      if (e instanceof Error && /^GED_NAME_TOO_LONG #\d+$/.test(e.message)) {
        report(["NAME " + e.message.split(" ")[1]]);
        e = new Failure("GED_NAME_TOO_LONG");
      }
      fail(
        e instanceof Failure
          ? e
          : new Failure(
              e instanceof Error && ["UTF8", "OLD_BACKUP"].includes(e.message)
                ? e.message
                : "INVALID_BACKUP",
            ),
      );
      info("");
    } finally {
      wait(false);
    }
  }
  async function backup(format: "json" | "csv" | "5.5.1" | "7.0") {
    report([]);
    set([]);
    const src = await collect(s);
    if (format === "json" || format === "csv") {
      const output = [];
      for await (const part of pack(src.d, format, src.read)) {
        if (stop.current) return;
        output.push(part);
        info(part.name);
      }
      await api(
        "admin/backup?table=family_settings&revision=" + src.revision,
        s,
      );
      set(output);
    } else {
      const { text, warnings } = exportGed(src.d, format);
      report(warnings);
      set([{ name: "FamilyRoots-" + format + ".ged", blob: new Blob([text]) }]);
    }
  }
  async function preview() {
    setPreview("");
    review(undefined);
    report([]);
    const files = Array.from(input.current?.files ?? []);
    check(files.length);
    const current = await collect(s);
    if (files.length === 1 && /\.ged(com)?$/i.test(files[0]!.name)) {
      check(files[0]!.size <= 8000000 && !empty);
      const { d, warnings, families, unparsedNames } = importGed(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await files[0]!.arrayBuffer(),
        ),
        current.d,
      );
      validateData(d);
      report(
        unparsedNames
          ? [t("gedReviewNames", { n: unparsedNames }), ...warnings]
          : warnings,
      );
      setPreview(
        t("gedCounts", {
          people: d.people.length - current.d.people.length,
          families,
          relations:
            d.partner_edges.length +
            d.parent_edges.length -
            current.d.partner_edges.length -
            current.d.parent_edges.length,
        }),
      );
      review({ ...current, d });
      change("appendTree");
    } else {
      const incoming = await unpack(files);
      if (mode === "replaceTree")
        review({ ...incoming, revision: current.revision });
      else {
        const rows = conflicts(current.d, incoming.d);
        if (mode === "mergeTree" && rows.length)
          reviewConflicts({ current, incoming, rows });
        else review(combine(current, incoming, mode === "mergeTree"));
      }
    }
  }
  async function start() {
    if (
      !source ||
      !confirm(t("privacyNote")) ||
      !(await reconfirm(s, t("RECONFIRM")))
    )
      return;
    const id =
      job ||
      (
        await api<{ id: string }>(
          "admin/import?revision=" + source.revision,
          s,
          { counts: counts(source.d), schemaVersion: backupSchemaVersion },
        )
      ).id;
    remember(id);
    await restore(s, source, id, info, () => stop.current);
  }
  return (
    <div className="panel">
      <h1>{t("transfer")}</h1>
      {!empty && !job && (
        <div className="actions">
          <Link to="/admin/data/export">{t("backup")}</Link>
          <Link to="/admin/data/import">{t("laterImport")}</Link>
        </div>
      )}
      <p>
        FamilyRoots {appVersion} · Schema {backupSchemaVersion}
      </p>
      <p>{t("privacyNote")}</p>
      <ErrorBox error={error} />
      <p role="status">{status}</p>
      {!empty && !importOnly && (
        <>
          <h2>{t("backup")}</h2>
          <div className="actions">
            {(["json", "csv", "5.5.1", "7.0"] as const).map((f) => (
              <button
                key={f}
                disabled={busy || !!job}
                onClick={() => run(() => backup(f))}
              >
                {f.includes(".") ? "GEDCOM " + f : f.toUpperCase()}
              </button>
            ))}
          </div>
          <p>{t("lossNote")}</p>
          {result.map((file) => (
            <button
              key={file.name}
              onClick={() => download(file.blob, file.name)}
            >
              {t("saveFile")} · {file.name}
            </button>
          ))}
        </>
      )}
      {!exportOnly && (
        <>
          {copies.map((r) => (
            <div className="row" key={r.id}>
              {t(r.state)} {r.personSchema && " · Schema " + r.personSchema} ·{" "}
              {new Date(r.created_at).toLocaleString()}
              {!!r.resumable && !source && (
                <Link to={"/admin/data/import/" + r.id}>
                  {t("resume")} · {r.seq}
                </Link>
              )}
              {!!r.resumable && source && (
                <button disabled={busy} onClick={() => remember(r.id)}>
                  {t("resume")} · {r.seq}
                </button>
              )}
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (
                      !confirm(t("discardNote")) ||
                      !(await reconfirm(s, t("RECONFIRM")))
                    )
                      return;
                    let more = true;
                    while (more && !stop.current) {
                      const result = await api<{ more?: boolean }>(
                        "admin/discard",
                        s,
                        { id: r.id },
                        "POST",
                        undefined,
                        crypto.randomUUID(),
                      );
                      more = !!result.more;
                    }
                    remember("");
                    review(undefined);
                    await refresh();
                  })
                }
              >
                {t("purge")}
              </button>
            </div>
          ))}
          <h2>{t("previewImport")}</h2>
          <label>
            {t("chooseArchive")}
            <input
              type="file"
              ref={input}
              multiple
              accept={empty ? ".zip" : ".zip,.ged,.gedcom"}
              disabled={busy || !!job}
              onChange={() => review(undefined)}
            />
          </label>
          {!empty && (
            <select
              aria-label={t("previewImport")}
              value={mode}
              disabled={busy || !!job}
              onChange={(e) => {
                change(e.target.value);
                review(undefined);
              }}
            >
              {["replaceTree", "appendTree", "mergeTree"].map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          )}
          <button disabled={busy || !!job} onClick={() => run(preview)}>
            {t("previewImport")}
          </button>
        </>
      )}
      {warnings.length > 0 && (
        <details open>
          <summary>
            {t("conflicts")} · {warnings.length}
          </summary>
          <pre>{warnings.join("\n")}</pre>
        </details>
      )}
      {pending && (
        <fieldset disabled={busy}>
          <legend>
            {t("conflicts")} · {pending.rows.length}
          </legend>
          <p>{t("mergeHelp")}</p>
          {pending.rows.map(({ id, local, incoming }) => (
            <details key={id} open={!choices[id]}>
              <summary>
                {label(local)} · {id}
              </summary>
              <label>
                {t("chooseProfile")}
                <select
                  value={choices[id] ?? ""}
                  onChange={(e) =>
                    choose({
                      ...choices,
                      [id]: e.target.value as Choices[string],
                    })
                  }
                >
                  <option value="" disabled>
                    {t("chooseProfile")}
                  </option>
                  <option value="local">
                    {t("localProfile")} · {label(local)}
                  </option>
                  <option value="incoming">
                    {t("incomingProfile")} · {label(incoming)}
                  </option>
                </select>
              </label>
              {([pending.current, pending.incoming] as const).map(
                ({ d }, i) => (
                  <div key={i}>
                    <strong>{t(i ? "incomingProfile" : "localProfile")}</strong>
                    <pre>
                      {JSON.stringify(
                        {
                          profile: i ? incoming : local,
                          aliases: d.person_names.filter(
                            (r) => r.person_id === id,
                          ),
                          visibility: d.field_visibility
                            .filter((r) => r.resource_id === id)
                            .map((r) => [r.field_key, r.visibility]),
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </div>
                ),
              )}
            </details>
          ))}
          <button
            disabled={pending.rows.some((r) => !choices[r.id])}
            onClick={() =>
              run(async () => {
                review(
                  combine(pending.current, pending.incoming, true, choices),
                );
              })
            }
          >
            {t("applyMerge")}
          </button>
        </fieldset>
      )}
      {source && (
        <>
          <h3>{t(mode)}</h3>
          {previewStats && <p>{previewStats}</p>}
          <pre>{JSON.stringify(counts(source.d), null, 2)}</pre>
          <button
            className="primary"
            disabled={busy}
            onClick={() => run(start)}
          >
            {t("startImport")}
          </button>
        </>
      )}
      {job && (
        <button
          onClick={() => {
            stop.current = true;
            void run(async () => {
              stop.current = true;
              await api("admin/import/" + job, s, {}, "DELETE");
              remember("");
              await refresh();
              review(undefined);
            });
          }}
        >
          {t("abortImport")}
        </button>
      )}
      {!job && <Link to={empty ? "/admin/setup" : "/admin"}>{t("back")}</Link>}
    </div>
  );
}
