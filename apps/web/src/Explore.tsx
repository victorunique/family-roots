import { useTranslation } from "react-i18next";
import { useEffect, useState, lazy, Suspense } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  type Person,
  type Session,
  type Settings,
} from "../../../packages/domain";
import {
  ends,
  search,
  type Graph,
  type Relation,
} from "../../../packages/domain/graph";
import type { resolvePair } from "../../../packages/kinship";
import { save, preference } from "../../../packages/i18n";
import { api, queries } from "./api";
import { Editor, ErrorBox } from "./Forms";
import { Profile } from "./Details";
import { branch } from "./graph";
import { Timeline } from "./Timeline";
import { useWrite } from "./useWrite";
import { RelationEditor, RelativeActions } from "./RelationEditor";
import type { RelativeRole } from "./RelativeFields";
import { Speak } from "./Speak";
const Tree = lazy(() => import("./Tree"));
type Props = {
  graph: Graph;
  s: Session;
  f: Settings;
  label: (p: Person) => string;
};
type TreeTarget = { anchor: string; existing?: string; relationId?: string };
type Options = Props & {
  openTree: (target: TreeTarget) => void;
  focus: string;
  centre: (id: string) => void;
  select: (a: string, b: string) => void;
};
function Picker({
  options: o,
  title,
  value,
  choose,
  empty = "select",
}: {
  options: Props;
  title: string;
  value: string;
  choose: (id: string) => void;
  empty?: string;
}) {
  const { t } = useTranslation();
  return (
    <label>
      {t(title)}
      <select value={value} onChange={(e) => choose(e.target.value)}>
        <option value="">{t(empty)}</option>
        {o.graph.people.map((p) => (
          <option key={p.id} value={p.id}>
            {o.label(p)} · {p.id.slice(-5)}
          </option>
        ))}
      </select>
    </label>
  );
}
function PersonView({ o, p }: { o: Options; p: Person }) {
  const { t } = useTranslation(),
    navigate = useNavigate();
  const [edit, show] = useState<Relation | boolean>(false);
  const { write, busy, error } = useWrite(o.s);
  const [confirm, ask] = useState(false);
  const admin = o.s.role === "admin";
  const relatives = o.graph.relations.filter((r) => ends(r).includes(p.id));
  const impact = useQuery({
    queryKey: ["impact", p.id],
    queryFn: () =>
      api<{ relations: number; story: number; event: number; media: number }>(
        "people/" + p.id + "/impact",
        o.s,
      ),
    enabled: confirm,
  });
  return (
    <>
      <h1>{o.label(p)}</h1>
      <div className="actions">
        {admin && (
          <button className="primary" onClick={() => show(true)}>
            {t("connections")}
          </button>
        )}
        {admin && !relatives.length && o.graph.people.length > 1 && (
          <button onClick={() => o.openTree({ anchor: p.id, existing: "" })}>
            {t("linkTree")}
          </button>
        )}
        <button onClick={() => o.openTree({ anchor: p.id })}>
          {t("focus")}
        </button>
        <button onClick={() => o.select(p.id, "")}>
          {t("viewRelationship")}
        </button>
        {admin && (
          <Link className="secondary" to={"/admin/people/" + p.id + "/edit"}>
            {t("edit")}
          </Link>
        )}
      </div>
      <Profile p={p} zone={o.f.timezone} />
      <Timeline
        person={p.id}
        context={{
          s: o.s,
          zone: o.f.timezone,
          people: o.graph.people,
          label: o.label,
        }}
      />
      <h2>{t("relatives")}</h2>
      {relatives.map((r) => {
        const other = ends(r).find((id) => id !== p.id)!,
          person = o.graph.people.find((v) => v.id === other)!;
        return (
          <div className="row" key={r.id}>
            <Link to={"/people/" + other}>{o.label(person)}</Link>
            <span>
              {t(
                r.type === "parent"
                  ? r.parentId === p.id
                    ? "child"
                    : "parent"
                  : r.type,
              )}{" "}
              · {t(r.kind === "step" ? "stepParent" : r.kind)}{" "}
              {r.type !== "sibling" && t(r.status)}
            </span>
            <button onClick={() => o.select(p.id, other)}>
              {t("viewRelationship")}
            </button>
            {admin && (
              <>
                <button onClick={() => show(r)}>{t("edit")}</button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(t("unlink")))
                      void write(
                        "relationships/" + r.id,
                        {},
                        "DELETE",
                        r.version,
                      );
                  }}
                >
                  {t("remove")}
                </button>
              </>
            )}
          </div>
        );
      })}
      {admin && (
        <>
          {edit ? (
            <RelationEditor
              key={typeof edit === "boolean" ? "new" : edit.id}
              o={o}
              p={p}
              old={typeof edit === "boolean" ? undefined : edit}
              close={() => show(false)}
            />
          ) : (
            <div className="actions">
              <button onClick={() => ask(true)}>{t("remove")}</button>
            </div>
          )}
          {confirm && impact.data && (
            <section className="panel">
              <p>{t("impact", { n: impact.data.relations })}</p>
              <p>
                {t("story")} · {impact.data.story}　{t("event")} ·{" "}
                {impact.data.event}　{t("media")} · {impact.data.media}
              </p>
              <button onClick={() => ask(false)}>{t("cancel")}</button>
              <button
                disabled={busy}
                onClick={async () => {
                  if (await write("people/" + p.id, {}, "DELETE", p.version))
                    navigate("/people");
                }}
              >
                {t("remove")}
              </button>
            </section>
          )}
          <ErrorBox error={error ?? impact.error} />
        </>
      )}
    </>
  );
}
function Directory({ o, editable = true }: { o: Options; editable?: boolean }) {
  const admin = editable && o.s.role === "admin";
  const [adding, add] = useState("");
  const person = o.graph.people.find((p) => p.id === adding);
  const linked = new Set(o.graph.relations.flatMap(ends));
  const { t } = useTranslation();
  const [q, set] = useState(""),
    [life, status] = useState(""),
    [id, pick] = useState(""),
    [lo, lower] = useState(""),
    [hi, upper] = useState(""),
    [limit, more] = useState(50);
  const group = id ? branch(o.graph, id) : null;
  const rows = search(o.graph.people, q).filter((p) => {
    const birth = p.birthDate,
      year =
        birth &&
        ("year" in birth
          ? birth.year
          : "date" in birth
            ? Number(birth.date.slice(0, 4))
            : undefined);
    return (
      (!group || group.has(p.id)) &&
      (!life || life === p.lifeStatus) &&
      (!lo || (year && year >= Number(lo))) &&
      (!hi || (year && year <= Number(hi)))
    );
  });
  return (
    <section>
      <label>
        {t("search")}
        <input type="search" value={q} onChange={(e) => set(e.target.value)} />
      </label>
      <details>
        <summary>{t("filters")}</summary>
        <label>
          {t("lifeStatus")}
          <select value={life} onChange={(e) => status(e.target.value)}>
            <option value="">{t("all")}</option>
            {["living", "deceased", "unknown"].map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
        <Picker
          options={o}
          title="branch"
          empty="all"
          value={id}
          choose={pick}
        />
        <label>
          {t("startYear")}
          <input
            type="number"
            value={lo}
            onChange={(e) => lower(e.target.value)}
          />
        </label>
        <label>
          {t("endYear")}
          <input
            type="number"
            value={hi}
            onChange={(e) => upper(e.target.value)}
          />
        </label>
      </details>
      <button
        onClick={() => {
          set("");
          status("");
          pick("");
          lower("");
          upper("");
        }}
      >
        {t("clear")}
      </button>
      {!rows.length && <p>{t("none")}</p>}
      {rows.slice(0, limit).map((p) => (
        <div key={p.id} className="row">
          <Link to={"/people/" + p.id}>{o.label(p)}</Link>
          <small>{p.id.slice(-5)}</small>
          {admin && !linked.has(p.id) && <small>{t("unlinked")}</small>}
          {admin && (
            <button onClick={() => add(p.id)}>{t("connections")}</button>
          )}
          <button onClick={() => o.select(p.id, "")}>
            {t("viewRelationship")}
          </button>
        </div>
      ))}
      {admin && person && (
        <RelationEditor o={o} p={person} close={() => add("")} />
      )}
      {rows.length > limit && (
        <button onClick={() => more(limit + 50)}>{t("next")}</button>
      )}
    </section>
  );
}
type Answer = ReturnType<typeof resolvePair>;
type Candidate = Answer["forward"]["candidates"][number];
function Alias({ o, r }: { o: Options; r: Candidate }) {
  const { t } = useTranslation(),
    { write, busy, error } = useWrite(o.s);
  const old = r.address;
  return (
    <details>
      <summary>{t("custom")}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const type = data.has("type");
          void write(
            "kinship-overrides" + (old ? "/" + old.id : ""),
            {
              ...(type
                ? { relationKey: r.relationKey }
                : { from: r.path.people[0], to: r.path.people.at(-1) }),
              zh: data.get("zh"),
              en: data.get("en"),
              pinyin: data.get("pinyin"),
              visibility: data.has("private") ? "admin" : "family",
            },
            old ? "PATCH" : "POST",
            old?.version,
          );
        }}
      >
        {(["zh", "pinyin", "en"] as const).map((k) => (
          <label key={k}>
            {t(k)}
            <input name={k} defaultValue={old?.[k]} />
          </label>
        ))}
        <label className="check">
          <input
            name="type"
            type="checkbox"
            defaultChecked={!!old?.relationKey}
          />
          {t("typeAlias")}
        </label>
        <label className="check">
          <input
            name="private"
            type="checkbox"
            defaultChecked={old?.visibility === "admin"}
          />
          {t("privateField")}
        </label>
        <div className="actions">
          <button disabled={busy}>{t("save")}</button>
          {old && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void write(
                  "kinship-overrides/" + old.id,
                  {},
                  "DELETE",
                  old.version,
                )
              }
            >
              {t("clear")}
            </button>
          )}
        </div>
        <ErrorBox error={error} />
      </form>
    </details>
  );
}
function Answers({ o, a, b }: { o: Options; a: string; b: string }) {
  const { t } = useTranslation();
  const [result, set] = useState<Answer>(),
    [budget, change] = useState(50000),
    [error, fail] = useState(false);
  useEffect(() => {
    set(undefined);
    fail(false);
    if (!budget) return;
    const worker = new Worker(new URL("./kin.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e) => set(e.data);
    worker.onerror = () => fail(true);
    worker.postMessage({ graph: o.graph, from: a, to: b, budget });
    return () => worker.terminate();
  }, [o.graph, a, b, budget]);
  const name = (id: string) =>
    o.label(o.graph.people.find((p) => p.id === id)!);
  if (!result)
    return (
      <div className="actions">
        {error ? t("UNAVAILABLE") : budget ? t("loading") : null}
        <button onClick={() => change(budget ? 0 : 50000)}>
          {t(budget ? "cancel" : "retry")}
        </button>
      </div>
    );
  return (
    <>
      {[result.forward, result.reverse].map((dir, i) => (
        <article key={i} className="panel answer">
          <h2>{t("direction", { a: name(i ? b : a), b: name(i ? a : b) })}</h2>
          {dir.certainty !== "confirmed" && <p>{t(dir.certainty)}</p>}
          {dir.candidates.map((r) => (
            <section key={r.relationKey}>
              {r.address && (
                <p>
                  {t("custom")} · {r.address.zh} {r.address.pinyin}{" "}
                  {r.address.en}
                </p>
              )}
              <small>{t("everyday")}</small>
              <strong lang="zh-CN">{r.everyday}</strong>{" "}
              <span lang="en-GB">{r.everydayEn}</span>
              <small>{t("standard")}</small>
              <b lang="zh-CN">{r.standard}</b>{" "}
              <span lang="zh-Latn">{r.pinyin}</span> ·{" "}
              <span lang="en-GB">{r.english}</span>
              <Speak zh={r.standard} en={r.english} />
              {r.degreeLabel && (
                <p>
                  {t("sibling")} · {t(r.degreeLabel)}
                </p>
              )}
              <h3>{t("path")}</h3>
              <ol>
                {r.path.people.map((id, j) => {
                  const arc = r.path.steps[j - 1];
                  return (
                    <li key={id}>
                      {arc && (
                        <span>
                          →{" "}
                          {t(
                            {
                              u: "parent",
                              d: "child",
                              p: "partner",
                              s: "sibling",
                            }[arc.dir],
                          )}{" "}
                          (
                          {t(
                            arc.edge.kind === "step"
                              ? "stepParent"
                              : arc.edge.kind,
                          )}
                          ){" "}
                        </span>
                      )}
                      <Link to={"/people/" + id}>{name(id)}</Link>
                    </li>
                  );
                })}
              </ol>
              {o.s.role === "admin" && <Alias o={o} r={r} />}
            </section>
          ))}
          {!dir.complete && (
            <button
              onClick={() => {
                set(undefined);
                change(budget * 2);
              }}
            >
              {t("analyze")}
            </button>
          )}
        </article>
      ))}
    </>
  );
}
function TreePage({
  o,
  initial,
  printing,
}: {
  o: Options;
  initial: TreeTarget | undefined;
  printing: boolean;
}) {
  const { t } = useTranslation();
  const [mode, view] = useState(() =>
    innerWidth < 640 && !printing ? "list" : "vertical",
  );
  const [editing, edit] = useState<
    { anchor: string; role?: RelativeRole; existing?: string } | undefined
  >(initial?.existing !== undefined ? initial : undefined);
  const [last, saved] = useState(initial?.relationId);
  const admin = !printing && o.s.role === "admin";
  const anchor = o.graph.people.find((p) => p.id === editing?.anchor);
  const focused = o.graph.people.find((p) => p.id === o.focus);
  const actions = (p: Person) =>
    admin && (
      <RelativeActions
        person={p}
        name={o.label(p)}
        add={(role) => edit({ anchor: p.id, role })}
      />
    );
  if (!focused)
    return (
      <>
        <h1>{t("tree")}</h1>
        <p>{t("empty")}</p>
        {admin && (
          <Link className="primary" to="/admin/people/new">
            {t("addFirst")}
          </Link>
        )}
      </>
    );
  return (
    <>
      <div className="tree-title">
        <h1>{t("tree")}</h1>
        <Picker
          options={o}
          title="centre"
          choose={(id) => {
            if (id) {
              saved(undefined);
              o.centre(id);
            }
          }}
          value={o.focus}
        />
        <div className="actions">
          {["vertical", "centred", "list"].map((k) => (
            <button key={k} aria-pressed={mode === k} onClick={() => view(k)}>
              {t(k)}
            </button>
          ))}
        </div>
      </div>
      {mode === "list" ? (
        <>
          {actions(focused)}
          <Directory o={o} editable={!printing} />
        </>
      ) : (
        <Suspense fallback={<p>{t("loading")}</p>}>
          <Tree
            key={mode + o.focus}
            {...o}
            centre={(id) => {
              saved(undefined);
              o.centre(id);
            }}
            mode={mode}
            actions={actions}
            lastRelation={last}
          />
        </Suspense>
      )}
      {admin && anchor && editing && (
        <RelationEditor
          o={o}
          p={anchor}
          role={editing.role}
          existing={editing.existing}
          close={() => edit(undefined)}
          saved={saved}
        />
      )}
    </>
  );
}

export function Explore({
  options: o,
  target,
  a,
  b,
}: {
  options: Options;
  target: TreeTarget | undefined;
  a: string;
  b: string;
}) {
  const { t } = useTranslation(),
    { pathname } = useLocation(),
    navigate = useNavigate();
  const list = o.graph.people;
  const person = list.find(
    (p) =>
      pathname === "/people/" + p.id ||
      pathname === "/admin/people/" + p.id + "/edit",
  );
  if (person)
    return pathname.startsWith("/admin/") ? (
      o.s.role === "admin" ? (
        <Editor
          session={o.s}
          settings={o.f}
          person={person}
          adding
          done={() => {
            void queries.invalidateQueries();
            navigate("/people/" + person.id);
          }}
        />
      ) : (
        <p>{t("NOT_FOUND")}</p>
      )
    ) : (
      <PersonView key={person.id} o={o} p={person} />
    );
  if (pathname === "/people") return <Directory o={o} />;
  if (o.s.role === "admin" && pathname === "/admin/relationships")
    return <RelationshipManager o={o} />;
  if (pathname === "/tree" || pathname === "/tree/print")
    return (
      <TreePage
        key={pathname}
        o={o}
        initial={target}
        printing={pathname === "/tree/print"}
      />
    );
  if (pathname !== "/relationships" && pathname !== "/admin/kinship")
    return <p>{t("NOT_FOUND")}</p>;
  return (
    <>
      <h1>{t(pathname === "/admin/kinship" ? "override" : "kin")}</h1>
      {pathname === "/admin/kinship" &&
        o.s.role === "admin" &&
        o.graph.overrides.map((r) => (
          <div key={r.id} className="row">
            <b>
              {r.zh} {r.pinyin} {r.en}
            </b>
            {r.from && r.to ? (
              <button onClick={() => o.select(r.from!, r.to!)}>
                {t("edit")}
              </button>
            ) : (
              <small>{r.relationKey}</small>
            )}
          </div>
        ))}
      <div className="pickers">
        <Picker
          options={o}
          title="speaker"
          value={a}
          choose={(id) => o.select(id, b)}
        />
        <button onClick={() => o.select(b, a)}>{t("swap")}</button>
        <Picker
          options={o}
          title="target"
          value={b}
          choose={(id) => o.select(a, id)}
        />
      </div>
      {a &&
        b &&
        list.some((p) => p.id === a) &&
        list.some((p) => p.id === b) && (
          <>
            {pathname === "/relationships" &&
              o.s.role === "admin" &&
              a !== b && (
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => o.openTree({ anchor: a, existing: b })}
                  >
                    {t("linkPair")}
                  </button>
                </div>
              )}
            <Answers key={a + b} o={o} a={a} b={b} />
          </>
        )}
    </>
  );
}
export function useExplorer(props: Props) {
  const navigate = useNavigate();
  const [focus, set] = useState(preference("focus", ""));
  const [target, setTarget] = useState<TreeTarget>();
  const { pathname } = useLocation();
  // Keep the handoff in memory only, and consume it on entering the tree.
  useEffect(() => {
    if (pathname === "/tree") setTarget(undefined);
  }, [pathname]);
  const [[a, b], choose] = useState<[string, string]>(["", ""]);
  const list = props.graph.people;
  const centre = (id: string) => {
    save("focus", id);
    set(id);
  };
  const select = (x: string, y: string) => {
    choose([x, y]);
    navigate("/relationships");
  };
  const validated =
    [focus, props.f?.defaultFocusId].find((id) =>
      list.some((p) => p.id === id),
    ) ||
    list[0]?.id ||
    "";
  const openTree = (target: TreeTarget) => {
    centre(target.anchor);
    setTarget(target);
    navigate("/tree");
  };
  return {
    options: { ...props, focus: validated, centre, select, openTree },
    a,
    b,
    target,
  };
}
function RelationshipManager({ o }: { o: Options }) {
  const { t } = useTranslation();
  const [selected, choose] = useState(o.focus),
    [editing, edit] = useState<Relation | true>();
  const person = o.graph.people.find((p) => p.id === selected);
  const { write, error, busy } = useWrite(o.s);
  const edges = o.graph.relations.filter((r) => ends(r).includes(selected));
  return (
    <>
      <h1>{t("manageLinks")}</h1>
      <Picker
        options={o}
        title="person"
        value={selected}
        choose={(id) => {
          choose(id);
          edit(undefined);
        }}
      />
      <ErrorBox error={error} />
      {person &&
        (editing ? (
          <RelationEditor
            o={o}
            p={person}
            old={editing === true ? undefined : editing}
            close={() => edit(undefined)}
          />
        ) : (
          <>
            <div className="actions">
              <button className="primary" onClick={() => edit(true)}>
                {t("connections")}
              </button>
            </div>
            {!edges.length && <p>{t("emptyList")}</p>}
            {edges.map((r) => {
              const [x, y] = ends(r),
                other = o.graph.people.find(
                  (p) => p.id === (x === selected ? y : x),
                );
              return (
                other && (
                  <div className="row tree-links" key={r.id}>
                    <Link to={"/people/" + other.id}>{o.label(other)}</Link>
                    <span>
                      {t(r.type)} ·{" "}
                      {t(r.kind === "step" ? "stepParent" : r.kind)} ·{" "}
                      {t(r.visibility === "admin" ? "onlyAdmin" : "shared")}
                    </span>
                    <button onClick={() => edit(r)}>{t("edit")}</button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        confirm(t("remove")) &&
                        write("relationships/" + r.id, {}, "DELETE", r.version)
                      }
                    >
                      {t("remove")}
                    </button>
                  </div>
                )
              );
            })}
          </>
        ))}
    </>
  );
}
