import { useTranslation } from "react-i18next";
import { useEffect, useState, lazy, Suspense } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  ArrowRight,
  Crosshair,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Waypoints,
} from "lucide-react";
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
import { Portrait, Timeline } from "./Timeline";
import { useWrite } from "./useWrite";
import { RelationEditor, RelativeActions } from "./RelationEditor";
import type { RelativeRole } from "./RelativeFields";
import { Speak } from "./Speak";
import { PersonCombobox, disambiguate } from "./components/PersonCombobox";
import { AlertDialog } from "./components/AlertDialog";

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

function groupRelatives(p: Person, relations: readonly Relation[]) {
  const groups: Record<RelativeRole, Relation[]> = {
    parent: [],
    partner: [],
    sibling: [],
    child: [],
  };
  for (const r of relations) {
    if (!ends(r).includes(p.id)) continue;
    if (r.type === "parent") {
      groups[r.parentId === p.id ? "child" : "parent"].push(r);
    } else if (r.type === "partner") {
      groups.partner.push(r);
    } else {
      groups.sibling.push(r);
    }
  }
  return groups;
}

function PersonView({ o, p }: { o: Options; p: Person }) {
  const { t } = useTranslation(),
    navigate = useNavigate();
  const [edit, show] = useState<
    Relation | { role?: RelativeRole } | undefined
  >();
  const [unlinkTarget, setUnlinkTarget] = useState<Relation>();
  const { write, busy, error } = useWrite(o.s);
  const [confirmDelete, askDelete] = useState(false);
  const admin = o.s.role === "admin";
  const relatives = o.graph.relations.filter((r) => ends(r).includes(p.id));
  const grouped = groupRelatives(p, o.graph.relations);
  const impact = useQuery({
    queryKey: ["impact", p.id],
    queryFn: () =>
      api<{ relations: number; story: number; event: number; media: number }>(
        "people/" + p.id + "/impact",
        o.s,
      ),
    enabled: confirmDelete,
  });

  const groupMeta: readonly [RelativeRole, string][] = [
    ["parent", "parentsGroup"],
    ["partner", "partnersGroup"],
    ["sibling", "siblingsGroup"],
    ["child", "childrenGroup"],
  ];

  return (
    <div className="profile-page">
      <section className="panel profile-header">
        <div className="profile-hero">
          <div className="profile-avatar-lg">
            <Portrait p={p} s={o.s} label={o.label(p)} />
          </div>
          <div className="profile-title">
            <h1>{o.label(p)}</h1>
            {p.nicknames && p.nicknames.length > 0 && (
              <p className="profile-nick">{p.nicknames.join(" · ")}</p>
            )}
          </div>
        </div>
        <div className="actions">
          <button
            className="primary"
            onClick={() => o.openTree({ anchor: p.id })}
          >
            <Crosshair aria-hidden="true" />
            {t("focus")}
          </button>
          <button onClick={() => o.select(p.id, "")}>
            <Waypoints aria-hidden="true" />
            {t("viewRelationship")}
          </button>
          {admin && (
            <button onClick={() => show({})}>
              <UserPlus aria-hidden="true" />
              {t("connections")}
            </button>
          )}
          {admin && !relatives.length && o.graph.people.length > 1 && (
            <button onClick={() => o.openTree({ anchor: p.id, existing: "" })}>
              {t("linkTree")}
            </button>
          )}
          {admin && (
            <Link className="secondary" to={"/admin/people/" + p.id + "/edit"}>
              <Pencil aria-hidden="true" />
              {t("edit")}
            </Link>
          )}
        </div>
      </section>

      <div className="profile-grid">
        <section className="panel">
          <h2>{t("overview")}</h2>
          <Profile p={p} zone={o.f.timezone} />
        </section>

        <section className="panel">
          <h2>{t("relatives")}</h2>
          {!relatives.length && <p>{t("emptyList")}</p>}
          {groupMeta.map(([role, titleKey]) => {
            const items = grouped[role];
            if (!items.length && !admin) return null;
            return (
              <div key={role} className="relative-group">
                <div className="relative-group-head">
                  <h3>{t(titleKey)}</h3>
                  {admin && (
                    <button
                      type="button"
                      className="ghost-sm"
                      aria-label={t("add_" + role)}
                      onClick={() => show({ role })}
                    >
                      <Plus aria-hidden="true" />
                    </button>
                  )}
                </div>
                {items.map((r) => {
                  const other = ends(r).find((id) => id !== p.id)!;
                  const person = o.graph.people.find((v) => v.id === other)!;
                  return (
                    <div className="row relative-row" key={r.id}>
                      <Portrait p={person} s={o.s} label={o.label(person)} />
                      <div className="relative-row-info">
                        <Link to={"/people/" + other}>{o.label(person)}</Link>
                        <small>
                          {t(r.kind === "step" ? "stepParent" : r.kind)}
                          {r.type !== "sibling" ? " · " + t(r.status) : ""}
                        </small>
                      </div>
                      <div className="relative-row-btns">
                        <button onClick={() => o.select(p.id, other)}>
                          {t("viewRelationship")}
                        </button>
                        {admin && (
                          <>
                            <button onClick={() => show(r)}>{t("edit")}</button>
                            <button
                              disabled={busy}
                              onClick={() => setUnlinkTarget(r)}
                            >
                              {t("remove")}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </section>
      </div>

      <section className="panel">
        <Timeline
          person={p.id}
          context={{
            s: o.s,
            zone: o.f.timezone,
            people: o.graph.people,
            label: o.label,
          }}
        />
      </section>

      {admin && (
        <>
          {edit && (
            <RelationEditor
              key={"id" in edit ? edit.id : "new-" + (edit.role ?? "")}
              o={o}
              p={p}
              old={"id" in edit ? edit : undefined}
              role={"id" in edit ? undefined : edit.role}
              close={() => show(undefined)}
            />
          )}
          <AlertDialog
            open={!!unlinkTarget}
            title={t("remove")}
            message={t("unlink")}
            confirmLabel={t("remove")}
            cancelLabel={t("cancel")}
            danger
            busy={busy}
            onCancel={() => setUnlinkTarget(undefined)}
            onConfirm={async () => {
              if (!unlinkTarget) return;
              await write(
                "relationships/" + unlinkTarget.id,
                {},
                "DELETE",
                unlinkTarget.version,
              );
              setUnlinkTarget(undefined);
            }}
          />
          <div className="actions">
            <button className="danger-btn" onClick={() => askDelete(true)}>
              <Trash2 aria-hidden="true" />
              {t("remove")}
            </button>
          </div>
          {confirmDelete && impact.data && (
            <section className="panel danger-panel">
              <p>{t("impact", { n: impact.data.relations })}</p>
              <p>
                {t("story")} · {impact.data.story}　{t("event")} ·{" "}
                {impact.data.event}　{t("media")} · {impact.data.media}
              </p>
              <div className="actions">
                <button onClick={() => askDelete(false)}>{t("cancel")}</button>
                <button
                  className="danger-btn"
                  disabled={busy}
                  onClick={async () => {
                    if (await write("people/" + p.id, {}, "DELETE", p.version))
                      navigate("/tree?view=list");
                  }}
                >
                  {t("remove")}
                </button>
              </div>
            </section>
          )}
          <ErrorBox error={error ?? impact.error} />
        </>
      )}
    </div>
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
  const hasFilters = !!(q || life || id || lo || hi);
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
    <section className="directory-section">
      <div className="directory-toolbar">
        <label className="directory-search">
          <span>{t("search")}</span>
          <input
            type="search"
            value={q}
            placeholder={t("search")}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {hasFilters && (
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
        )}
        {admin && (
          <Link className="primary" to="/admin/people/new">
            <UserPlus aria-hidden="true" />
            {t("add")}
          </Link>
        )}
      </div>

      <details className="directory-filters">
        <summary>{t("filters")}</summary>
        <div className="filter-grid">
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
          <PersonCombobox
            title={t("branch")}
            people={o.graph.people}
            value={id}
            label={o.label}
            choose={pick}
            allowEmpty
            emptyLabel={t("all")}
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
        </div>
      </details>

      {!rows.length && <p className="empty-hint">{t("none")}</p>}
      <div className="people-grid">
        {rows.slice(0, limit).map((p) => {
          const hint = disambiguate(p, o.graph.people, o.label);
          return (
            <article key={p.id} className="person-card">
              <div className="person-card-main">
                <Portrait p={p} s={o.s} label={o.label(p)} />
                <div className="person-card-info">
                  <Link className="person-card-name" to={"/people/" + p.id}>
                    {o.label(p)}
                  </Link>
                  <div className="person-card-meta">
                    {hint && <small>{hint}</small>}
                    {p.lifeStatus && p.lifeStatus !== "unknown" && (
                      <small>{t(p.lifeStatus)}</small>
                    )}
                    {admin && !linked.has(p.id) && (
                      <span className="pill-warn">{t("unlinked")}</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="person-card-actions">
                <button
                  type="button"
                  onClick={() => o.openTree({ anchor: p.id })}
                >
                  <Crosshair aria-hidden="true" />
                  {t("tree")}
                </button>
                <button type="button" onClick={() => o.select(p.id, "")}>
                  <Waypoints aria-hidden="true" />
                  {t("viewRelationship")}
                </button>
                {admin && (
                  <button type="button" onClick={() => add(p.id)}>
                    <Plus aria-hidden="true" />
                    {t("connections")}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {admin && person && (
        <RelationEditor o={o} p={person} close={() => add("")} />
      )}
      {rows.length > limit && (
        <div className="actions">
          <button onClick={() => more(limit + 50)}>{t("next")}</button>
        </div>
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
    <details className="alias-box">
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
          <button className="primary" disabled={busy}>
            {t("save")}
          </button>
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

  const byId = (id: string) => o.graph.people.find((p) => p.id === id)!;
  const name = (id: string) => o.label(byId(id));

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
    <div className="kinship-grid">
      {[result.forward, result.reverse].map((dir, i) => {
        const fromId = i ? b : a;
        const toId = i ? a : b;
        return (
          <article key={i} className="panel answer">
            <div className="answer-head">
              <h2>{t("direction", { a: name(fromId), b: name(toId) })}</h2>
            </div>
            {dir.certainty !== "confirmed" && (
              <p className="answer-notice">{t(dir.certainty)}</p>
            )}
            {dir.candidates.map((r) => (
              <section key={r.relationKey} className="answer-card-body">
                {r.address && (
                  <div className="custom-pill">
                    <span>{t("custom")}</span>
                    <strong>
                      {r.address.zh} {r.address.pinyin} {r.address.en}
                    </strong>
                  </div>
                )}
                <div className="answer-primary">
                  <small>{t("everyday")}</small>
                  <div className="answer-hero-row">
                    <div>
                      <strong lang="zh-CN">{r.everyday}</strong>
                      <span className="answer-pinyin" lang="zh-Latn">
                        {r.pinyin}
                      </span>
                    </div>
                    <Speak zh={r.standard} en={r.english} />
                  </div>
                  {r.everydayEn && (
                    <span className="answer-en" lang="en-GB">
                      {r.everydayEn}
                    </span>
                  )}
                </div>
                <div className="answer-formal">
                  <small>{t("standard")}</small>
                  <div>
                    <b lang="zh-CN">{r.standard}</b> ·{" "}
                    <span lang="en-GB">{r.english}</span>
                  </div>
                  {r.degreeLabel && (
                    <small>
                      {t("sibling")} · {t(r.degreeLabel)}
                    </small>
                  )}
                </div>
                <h3>{t("path")}</h3>
                <ol className="path-chain">
                  {r.path.people.map((id, j) => {
                    const arc = r.path.steps[j - 1];
                    const stepPerson = byId(id);
                    return (
                      <li key={id} className="path-step">
                        {arc && (
                          <span className="path-edge">
                            <ArrowRight aria-hidden="true" />
                            <span>
                              {t(
                                {
                                  u: "parent",
                                  d: "child",
                                  p: "partner",
                                  s: "sibling",
                                }[arc.dir],
                              )}
                            </span>
                          </span>
                        )}
                        <Link className="path-node" to={"/people/" + id}>
                          <Portrait
                            p={stepPerson}
                            s={o.s}
                            label={o.label(stepPerson)}
                          />
                          <span>{o.label(stepPerson)}</span>
                        </Link>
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
        );
      })}
    </div>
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
  const [params, setParams] = useSearchParams();
  const paramView = params.get("view");
  const [mode, view] = useState(() =>
    paramView === "list" || paramView === "vertical"
      ? paramView
      : innerWidth < 640 && !printing
        ? "list"
        : "vertical",
  );
  useEffect(() => {
    if (paramView === "list" || paramView === "vertical") view(paramView);
  }, [paramView]);
  const [editing, edit] = useState<
    | { anchor: string; role?: RelativeRole; existing?: string; old?: Relation }
    | undefined
  >(initial?.existing !== undefined ? initial : undefined);
  const [removingRelation, setRemovingRelation] = useState<Relation>();
  const { write, busy } = useWrite(o.s);
  const [last, saved] = useState(initial?.relationId);
  const admin = !printing && o.s.role === "admin";
  const anchor = o.graph.people.find((p) => p.id === editing?.anchor);
  const focused = o.graph.people.find((p) => p.id === o.focus);

  if (!focused)
    return (
      <section className="panel empty-tree">
        <h1>{t("tree")}</h1>
        <p>{t("empty")}</p>
        {admin && (
          <Link className="primary" to="/admin/people/new">
            <UserPlus aria-hidden="true" />
            {t("addFirst")}
          </Link>
        )}
      </section>
    );

  const hudControls = (
    <>
      <PersonCombobox
        title={t("centre")}
        people={o.graph.people}
        value={o.focus}
        label={o.label}
        compact
        choose={(id) => {
          if (id) {
            saved(undefined);
            o.centre(id);
          }
        }}
      />
      <div className="segmented" role="group" aria-label={t("tree")}>
        {["vertical", "list"].map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={mode === k}
            onClick={() => {
              view(k);
              setParams(k === "list" ? { view: "list" } : {}, {
                replace: true,
              });
            }}
          >
            {t(k)}
          </button>
        ))}
      </div>
    </>
  );

  return (
    <div className={mode === "list" ? "tree-list-page" : "tree-canvas-page"}>
      <div className="tree-list-header">
        <h1>{t("tree")}</h1>
        <div className="tree-list-controls">{hudControls}</div>
      </div>
      {mode === "list" ? (
        <>
          {admin && (
            <RelativeActions
              person={focused}
              name={o.label(focused)}
              add={(role) => edit({ anchor: focused.id, role })}
            />
          )}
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
            onAddRelative={
              admin
                ? (person, role) => edit({ anchor: person.id, role })
                : undefined
            }
            onConnectPeople={
              admin
                ? (source, target, role) =>
                    edit({ anchor: source.id, existing: target.id, role })
                : undefined
            }
            onEditRelation={
              admin
                ? (relation) =>
                    edit({ anchor: ends(relation)[0], old: relation })
                : undefined
            }
            onDeleteRelation={admin ? setRemovingRelation : undefined}
            lastRelation={last}
          />
        </Suspense>
      )}
      {admin && anchor && editing && (
        <RelationEditor
          o={o}
          p={anchor}
          old={editing.old}
          role={editing.role}
          existing={editing.existing}
          close={() => edit(undefined)}
          saved={saved}
        />
      )}
      {admin && (
        <AlertDialog
          open={!!removingRelation}
          title={t("unlinkEdge")}
          message={t("unlink")}
          confirmLabel={t("unlinkEdge")}
          cancelLabel={t("cancel")}
          danger
          busy={busy}
          onCancel={() => setRemovingRelation(undefined)}
          onConfirm={async () => {
            if (!removingRelation) return;
            await write(
              "relationships/" + removingRelation.id,
              {},
              "DELETE",
              removingRelation.version,
            );
            setRemovingRelation(undefined);
          }}
        />
      )}
    </div>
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
    <section className="kinship-page">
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
      <div className="panel pickers">
        <PersonCombobox
          title={t("speaker")}
          people={list}
          value={a}
          label={o.label}
          choose={(id) => o.select(id, b)}
        />
        <button
          type="button"
          className="swap-btn"
          aria-label={t("swap")}
          title={t("swap")}
          onClick={() => o.select(b, a)}
        >
          <ArrowLeftRight aria-hidden="true" />
          <span className="sr-only">{t("swap")}</span>
        </button>
        <PersonCombobox
          title={t("target")}
          people={list}
          value={b}
          label={o.label}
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
    </section>
  );
}

export function useExplorer(props: Props) {
  const navigate = useNavigate();
  const [focus, set] = useState(preference("focus", ""));
  const [target, setTarget] = useState<TreeTarget>();
  const { pathname } = useLocation();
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
  const [removing, setRemoving] = useState<Relation>();
  const person = o.graph.people.find((p) => p.id === selected);
  const { write, error, busy } = useWrite(o.s);
  const edges = o.graph.relations.filter((r) => ends(r).includes(selected));
  return (
    <section>
      <h1>{t("manageLinks")}</h1>
      <PersonCombobox
        title={t("person")}
        people={o.graph.people}
        value={selected}
        label={o.label}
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
                    <button disabled={busy} onClick={() => setRemoving(r)}>
                      {t("remove")}
                    </button>
                  </div>
                )
              );
            })}
          </>
        ))}
      <AlertDialog
        open={!!removing}
        title={t("remove")}
        message={t("unlink")}
        confirmLabel={t("remove")}
        cancelLabel={t("cancel")}
        danger
        busy={busy}
        onCancel={() => setRemoving(undefined)}
        onConfirm={async () => {
          if (!removing) return;
          await write(
            "relationships/" + removing.id,
            {},
            "DELETE",
            removing.version,
          );
          setRemoving(undefined);
        }}
      />
    </section>
  );
}
