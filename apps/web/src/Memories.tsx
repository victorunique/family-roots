import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import {
  categories,
  type Memory,
  memoryInput,
} from "../../../packages/domain/memory";
import { DateEditor } from "./Details";
import { ErrorBox } from "./Forms";
import { useWrite } from "./useWrite";
import { type Context, useMemories, dateLabel, order } from "./Timeline";
import { api, queries, Failure } from "./api";
import { MultiPersonPicker } from "./components/PersonCombobox";
import { AlertDialog } from "./components/AlertDialog";
const url = (m: Memory) => "/api/v1/media/" + m.id;
function Asset({ m }: { m: Memory }) {
  const caption = m.titleZh || m.titleEn || "PDF";
  return m.mime === "application/pdf" ? (
    <a download href={url(m)}>
      ↓ {caption}
    </a>
  ) : (
    <img loading="lazy" src={url(m)} alt={m.titleZh || m.titleEn} />
  );
}
export function Reading({ m, media }: { m: Memory; media: Memory[] }) {
  const { t, i18n } = useTranslation(),
    zh = i18n.language === "zh-CN";
  const title = (zh ? m.titleZh : m.titleEn) || m.titleZh || m.titleEn;
  const body = (zh ? m.bodyZh : m.bodyEn) || m.bodyZh || m.bodyEn;
  const linked = media.filter((x) => m.attachments.includes(x.id));
  return (
    <div className="reading">
      <small>
        {[dateLabel(m.date), m.kind === "event" && t(m.category), m.place]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {title && <h2>{title}</h2>}
      {m.kind === "media" && m.id && <Asset m={m} />}
      {body && (
        <div lang={body === m.bodyZh ? "zh-CN" : "en-GB"}>
          <small>{body === m.bodyZh ? "中文" : "English"}</small>
          <Markdown
            skipHtml
            components={{
              a: ({ href, children }) =>
                href && /^https?:\/\//i.test(href) ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children} ↗
                  </a>
                ) : (
                  <>{children}</>
                ),
              img: ({ src }) => {
                const x = linked.find((item) => "media/" + item.id === src);
                return x ? <Asset m={x} /> : null;
              },
            }}
          >
            {body}
          </Markdown>
        </div>
      )}
      {linked.map((x) => (
        <Asset key={x.id} m={x} />
      ))}
    </div>
  );
}
function Upload({ c, done }: { c: Context; done: (id: string) => void }) {
  const { t } = useTranslation(),
    [file, pick] = useState<File>(),
    [src, set] = useState(""),
    [turn, rotate] = useState(0),
    [scale, zoom] = useState(1),
    [limit, resize] = useState(2048),
    [original, keep] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState<unknown>();
  useEffect(() => {
    if (!file || file.type === "application/pdf") {
      set("");
      return;
    }
    const src = URL.createObjectURL(file);
    set(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  async function send() {
    if (!file) return;
    wait(true);
    fail(null);
    try {
      let blob: Blob = file;
      if (file.size > (file.type === "application/pdf" ? 25 : 15) * 1e6)
        throw new Failure("TOO_LARGE");
      if (file.type !== "application/pdf" && !original) {
        const image = await createImageBitmap(file);
        const canvas = document.createElement("canvas"),
          ctx = canvas.getContext("2d")!;
        const factor =
          Math.min(1, limit / Math.max(image.width, image.height)) * scale;
        const w = Math.max(1, Math.round(image.width * factor)),
          h = Math.max(1, Math.round(image.height * factor));
        canvas.width = turn % 2 ? h : w;
        canvas.height = turn % 2 ? w : h;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((turn * Math.PI) / 2);
        ctx.drawImage(image, -w / 2, -h / 2, w, h);
        image.close();
        blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (x) => (x ? resolve(x) : reject(new Failure("UNSUPPORTED_FORMAT"))),
            "image/webp",
            0.85,
          ),
        );
      }
      const { id } = await api<{ id: string }>(
        "media",
        c.s,
        blob,
        "POST",
        undefined,
        crypto.randomUUID(),
      );
      await queries.invalidateQueries();
      done(id);
      pick(undefined);
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="panel">
      <p>{t("fileNote")}</p>
      <label>
        {t("media")}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            rotate(0);
            zoom(1);
            resize(2048);
            keep(false);
          }}
        />
      </label>
      {src && (
        <>
          <img
            alt=""
            className="preview"
            src={src}
            style={{
              transform: original
                ? ""
                : "rotate(" + turn * 90 + "deg) scale(" + scale + ")",
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={original}
              onChange={(e) => keep(e.target.checked)}
            />
            {t("originalFile")}
          </label>
          {!original && (
            <>
              <label>
                {t("imageSize")}
                <select
                  value={limit}
                  onChange={(e) => resize(Number(e.target.value))}
                >
                  <option value="2048">{t("photoSize")}</option>
                  <option value="512">{t("avatarSize")}</option>
                </select>
              </label>
              <button onClick={() => rotate((turn + 1) % 4)}>
                {t("rotateImage")}
              </button>
              <label>
                {t("zoomImage")}
                <input
                  type="range"
                  min=".25"
                  max="1"
                  step=".05"
                  value={scale}
                  onChange={(e) => zoom(+e.target.value)}
                />
              </label>
            </>
          )}
        </>
      )}
      <ErrorBox error={error} />
      <button className="primary" disabled={!file || busy} onClick={send}>
        {t("upload")}
      </button>
    </div>
  );
}
function Edit({
  c,
  m,
  media,
  close,
}: {
  c: Context;
  m: Memory;
  media: Memory[];
  close: () => void;
}) {
  const { t } = useTranslation(),
    [draft, set] = useState(m),
    { write, error, busy } = useWrite(c.s);
  function update<K extends keyof Memory>(key: K, value: Memory[K]) {
    set({ ...draft, [key]: value });
  }
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        const {
          id,
          version,
          mime: _mime,
          size: _size,
          sha: _sha,
          ...input
        } = draft;
        if (
          await write(
            id ? "memories/" + id : "memories",
            input,
            id ? "PATCH" : "POST",
            version,
          )
        )
          close();
      }}
    >
      {draft.kind === "event" && (
        <label>
          {t("category")}
          <select
            value={draft.category}
            onChange={(e) =>
              update("category", e.target.value as Memory["category"])
            }
          >
            {categories.map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
      )}
      {(["titleZh", "titleEn", "place", "bodyZh", "bodyEn"] as const).map(
        (key) => (
          <label key={key}>
            {t(key)}
            {key.startsWith("body") ? (
              <textarea
                rows={5}
                value={draft[key]}
                onChange={(e) => update(key, e.target.value)}
              />
            ) : (
              <input
                value={draft[key]}
                onChange={(e) => update(key, e.target.value)}
              />
            )}
          </label>
        ),
      )}
      <fieldset>
        <legend>{t("date")}</legend>
        <DateEditor value={draft.date} set={(v) => update("date", v)} />
      </fieldset>
      <MultiPersonPicker
        title={t("people")}
        people={c.people}
        value={draft.people}
        label={c.label}
        onChange={(next) => update("people", next)}
      />
      {draft.kind === "story" && media.length > 0 && (
        <div className="multi-picker">
          <label>{t("attachment")}</label>
          <div className="chip-list">
            {media.map((x) => {
              const active = draft.attachments.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  className={active ? "chip chip-selected" : "chip"}
                  aria-pressed={active}
                  onClick={() =>
                    update(
                      "attachments",
                      active
                        ? draft.attachments.filter((v) => v !== x.id)
                        : [...draft.attachments, x.id],
                    )
                  }
                >
                  {x.titleZh || x.titleEn || x.id.slice(-5)}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {draft.kind === "media" && (
        <>
          <label>
            {t("position")}
            <input
              type="number"
              value={draft.position}
              onChange={(e) => update("position", +e.target.value)}
            />
          </label>
          {draft.mime !== "application/pdf" && (
            <label>
              <input
                type="checkbox"
                checked={draft.avatar}
                onChange={(e) => update("avatar", e.target.checked)}
              />
              {t("avatar")}
            </label>
          )}
        </>
      )}
      <label>
        <input
          type="checkbox"
          checked={draft.visibility === "family"}
          onChange={(e) =>
            update("visibility", e.target.checked ? "family" : "admin")
          }
        />
        {t("shared")}
      </label>
      <details>
        <summary>{t("previewDoc")}</summary>
        <Reading m={draft} media={media} />
      </details>
      <ErrorBox error={error} />
      <div className="actions">
        <button className="primary" disabled={busy}>
          {t("save")}
        </button>
        <button type="button" onClick={close}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
export default function Memories({ c }: { c: Context }) {
  const { t } = useTranslation(),
    { pathname } = useLocation(),
    navigate = useNavigate(),
    storyId = pathname.startsWith("/stories/") ? pathname.slice(9) : "",
    [params] = useSearchParams(),
    [person, choose] = useState(params.get("person") ?? ""),
    [filter, search] = useState(""),
    kind: Memory["kind"] = pathname.endsWith("/events")
      ? "event"
      : pathname.endsWith("/media") || params.get("view") === "media"
        ? "media"
        : "story",
    [id, edit] = useState<string>(),
    [removing, setRemoving] = useState<Memory>();
  const { data, error } = useMemories(c.s),
    admin = c.s.role === "admin",
    { write, error: err } = useWrite(c.s);
  const media = (data ?? [])
    .filter((m) => m.kind === "media")
    .sort((a, b) => a.position - b.position);
  const items = (
    kind === "media"
      ? media
      : (data ?? [])
          .filter((m) => m.kind === kind)
          .sort((a, b) => order(a).localeCompare(order(b)))
  ).filter(
    (m) =>
      (!storyId || storyId === m.id) &&
      (!person || m.people.includes(person)) &&
      [m.titleZh, m.titleEn, dateLabel(m.date)]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  const current =
    id === "new"
      ? {
          ...memoryInput.parse({ kind: "media" }),
          kind,
          people: person ? [person] : [],
          id: "",
          version: 0,
        }
      : data?.find((x) => x.id === id);
  return (
    <>
      <h1>{t("memories")}</h1>
      <div className="actions">
        {(["story", "event", "media"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={kind === k}
            onClick={() => {
              edit(undefined);
              const path =
                k === "story" ? "stories" : k === "event" ? "events" : "media";
              const url =
                admin && pathname.startsWith("/admin/")
                  ? "/admin/" + path
                  : k === "media"
                    ? "/memories?view=media"
                    : "/" + path;
              navigate(
                url +
                  (person
                    ? (url.includes("?") ? "&" : "?") +
                      "person=" +
                      encodeURIComponent(person)
                    : ""),
              );
            }}
          >
            {t(k)}
          </button>
        ))}
      </div>
      <ErrorBox error={err || error} />
      {admin && current ? (
        <Edit
          key={current.id}
          m={current}
          c={c}
          close={() => edit(undefined)}
          media={media}
        />
      ) : (
        <>
          <div className="actions">
            <input
              aria-label={t("filterText")}
              placeholder={t("filterText")}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label={t("people")}
              value={person}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">{t("people")}</option>
              {c.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {c.label(p)}
                </option>
              ))}
            </select>
            {admin && kind !== "media" && (
              <button className="primary" onClick={() => edit("new")}>
                {t("newItem")}
              </button>
            )}
          </div>
          {admin && kind === "media" && <Upload c={c} done={edit} />}
          {!items.length && <p>{t(data ? "emptyList" : "loading")}</p>}
          <div className={kind === "media" ? "media-grid" : "memories-list"}>
            {items.map((m) => (
              <article key={m.id} className="panel memory-card">
                <Reading m={m} media={media} />
                {m.kind === "story" && (
                  <Link to={storyId ? "/stories" : "/stories/" + m.id}>
                    {t(storyId ? "back" : "readStory")}
                  </Link>
                )}
                {m.people.length > 0 && (
                  <p className="memory-people">
                    {c.people
                      .filter((p) => m.people.includes(p.id))
                      .map(c.label)
                      .join(" · ")}
                  </p>
                )}
                {admin && (
                  <div className="actions">
                    <span className="visibility-pill">
                      {t(m.visibility === "family" ? "shared" : "onlyAdmin")}
                    </span>
                    <button onClick={() => edit(m.id)}>{t("edit")}</button>
                    <button onClick={() => setRemoving(m)}>
                      {t("remove")}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          <AlertDialog
            open={!!removing}
            title={t("remove")}
            message={t("remove")}
            confirmLabel={t("remove")}
            cancelLabel={t("cancel")}
            danger
            onCancel={() => setRemoving(undefined)}
            onConfirm={async () => {
              if (!removing) return;
              await write(
                "memories/" + removing.id,
                {},
                "DELETE",
                removing.version,
              );
              setRemoving(undefined);
            }}
          />
        </>
      )}
    </>
  );
}
