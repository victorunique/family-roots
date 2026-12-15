import {
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useState,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  Navigate,
} from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Moon,
  Sun,
  Monitor,
  Languages,
  House,
  Settings2,
  LogOut,
  UsersRound,
  UserPlus,
  PanelLeftClose,
  PanelLeftOpen,
  Ellipsis,
  Network,
  Waypoints,
  BookOpen,
  ArrowRight,
  Database,
  History,
  HeartHandshake,
  X,
} from "lucide-react";
import { preference, save } from "../../../packages/i18n";
import type { Person, Session, Settings } from "../../../packages/domain";
import { api, Failure, reset, safePath, queries } from "./api";
import { Login, Editor, ErrorBox } from "./Forms";
import { Explore, useExplorer } from "./Explore";
import { displayName } from "../../../packages/domain/graph";
import { loadGraph } from "./graph";
import { Grove } from "./Grove";
import { Timeline, Portrait } from "./Timeline";
const Memories = lazy(() => import("./Memories"));
const Transfer = lazy(() => import("./Transfer"));
const Records = lazy(() => import("./Records"));
function Header({ logout }: { logout?: (() => void) | undefined }) {
  const { t, i18n } = useTranslation();
  const [theme, choose] = useState(preference("theme", "system"));
  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    function update() {
      document.documentElement.dataset.theme = ["dark", "light"].includes(theme)
        ? theme
        : system.matches
          ? "dark"
          : "light";
    }
    update();
    system.addEventListener("change", update);
    return () => system.removeEventListener("change", update);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);
  return (
    <header>
      <Link className="brand" to="/">
        <img src="/mark.svg" alt="" width="40" height="40" />
        FamilyRoots
      </Link>
      <div className="tools">
        <button
          onClick={() => {
            const lang = i18n.language === "zh-CN" ? "en-GB" : "zh-CN";
            save("locale", lang);
            void i18n.changeLanguage(lang);
          }}
        >
          <Languages />
          {t("language")}
        </button>
        <label className="choice">
          {theme === "dark" ? (
            <Moon />
          ) : theme === "light" ? (
            <Sun />
          ) : (
            <Monitor />
          )}
          <span>{t(theme)}</span>
          <select
            value={theme}
            aria-label={t("theme")}
            onChange={(e) => {
              choose(e.target.value);
              save("theme", e.target.value);
            }}
          >
            {["system", "light", "dark"].map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
        {logout && (
          <button aria-label={t("logout")} title={t("logout")} onClick={logout}>
            <LogOut />
          </button>
        )}
      </div>
    </header>
  );
}
function UpgradeTree({ s }: { s: Session }) {
  const { t } = useTranslation();
  const [busy, wait] = useState(false),
    [error, fail] = useState<unknown>();
  async function upgrade() {
    if (!window.confirm(t("upgradeConfirm"))) return;
    wait(true);
    fail(null);
    try {
      const { reconfirm } = await import("./Records");
      if (!(await reconfirm(s, t("RECONFIRM")))) return;
      await api(
        "admin/upgrade-tree",
        s,
        { confirm: "NEW_EMPTY_TREE" },
        "POST",
        undefined,
        crypto.randomUUID(),
      );
      window.dispatchEvent(new Event("expired"));
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel">
      <h1>{t("UPGRADE_REQUIRED")}</h1>
      <p>{t("upgradeInfo")}</p>
      <ErrorBox error={error} />
      <button className="primary" disabled={busy} onClick={upgrade}>
        {t("upgradeTree")}
      </button>
    </section>
  );
}
function Family({ s }: { s: Session }) {
  const { t, i18n } = useTranslation(),
    { pathname } = useLocation(),
    navigate = useNavigate();
  const admin = s.role === "admin",
    zh = i18n.language === "zh-CN";
  const label = (p: Person) => displayName(p, i18n.language) || t("relative");
  const settings = useQuery({
    queryKey: ["settings", s.role],
    queryFn: () => api<Settings>("settings", s),
  });
  const [first, preview] = useState<Person[]>();
  const people = useQuery({
    queryKey: ["people", s.role],
    queryFn: () => loadGraph(s, preview),
    enabled: !!settings.data?.initialized,
  });
  const [saved, mark] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const done = () => {
    void queries.invalidateQueries();
    navigate("/");
    mark(true);
  };
  const f = settings.data;
  const explorer = useExplorer({
    s,
    graph: people.data ?? { people: [], relations: [], overrides: [] },
    label,
    f: f!,
  });
  if (settings.error || people.error)
    return (
      <>
        <ErrorBox error={settings.error || people.error} />
        <button onClick={() => void queries.refetchQueries()}>
          {t("retry")}
        </button>
      </>
    );
  if (!f) return <p role="status">{t("loading")}</p>;
  const transferRoute =
    pathname === "/admin/transfer" ||
    /^\/admin\/data(?:\/(?:export|import(?:\/[a-f0-9-]+)?))?$/.test(pathname);
  if (!admin && pathname !== "/admin/setup" && pathname.startsWith("/admin"))
    return (
      <>
        <p role="alert">{t("FORBIDDEN")}</p>
        <Link to="/">{t("home")}</Link>
      </>
    );
  if (f.upgradeRequired)
    return admin ? <UpgradeTree s={s} /> : <p>{t("UPGRADE_REQUIRED")}</p>;
  if (!f.initialized)
    return !admin ? (
      <p>{t("waiting")}</p>
    ) : transferRoute ? (
      <Suspense fallback={<p>{t("loading")}</p>}>
        <Transfer s={s} empty />
      </Suspense>
    ) : pathname === "/admin/setup" ? (
      <>
        <Editor session={s} settings={f} done={done} />
        <Link to="/admin/transfer">{t("transfer")}</Link>
      </>
    ) : (
      <Navigate to="/admin/setup" replace />
    );
  if (["/login", "/admin/setup"].includes(pathname))
    return <Navigate to="/" replace />;
  const list = people.data?.people ?? (pathname === "/" ? first : undefined);
  const context = { s, people: list ?? [], label, zone: f.timezone };
  const isTreeRoute = pathname === "/tree" || pathname === "/tree/print";
  const focusPerson = list?.find((p) => p.id === explorer.options.focus);
  const add = (
    <Link className="primary" to="/admin/people/new">
      <UserPlus aria-hidden="true" />
      {t(list?.length ? "add" : "addFirst")}
    </Link>
  );
  const navItems = [
    ["/", "home", House],
    ["/tree", "tree", Network],
    ["/people", "people", UsersRound],
    ["/relationships", "kin", Waypoints],
    ["/memories", "memories", BookOpen],
    ...(admin ? [["/admin", "admin", Settings2] as const] : []),
  ] as const;

  return (
    <div
      className={
        "shell" +
        (navCollapsed ? " nav-collapsed" : "") +
        (isTreeRoute ? " shell-tree" : "")
      }
    >
      <nav aria-label="Main navigation">
        {navItems.map(([to, k, Icon], idx) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={idx >= 4 ? "nav-desktop-only" : ""}
            title={navCollapsed ? t(k) : ""}
            onClick={() => {
              mark(false);
              setMoreOpen(false);
            }}
          >
            <Icon aria-hidden="true" />
            <span>{t(k)}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className="nav-more-btn"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <Ellipsis aria-hidden="true" />
          <span>{t("more")}</span>
        </button>
        <button
          type="button"
          className="nav-collapse-btn"
          aria-label={t(navCollapsed ? "expandNav" : "collapseNav")}
          title={t(navCollapsed ? "expandNav" : "collapseNav")}
          onClick={() => setNavCollapsed((v) => !v)}
        >
          {navCollapsed ? (
            <PanelLeftOpen aria-hidden="true" />
          ) : (
            <PanelLeftClose aria-hidden="true" />
          )}
        </button>
      </nav>
      {moreOpen && (
        <div
          className="mobile-sheet-backdrop"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="mobile-sheet"
            role="dialog"
            aria-label={t("more")}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mobile-sheet-head">
              <strong>{t("more")}</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label={t("close")}
                onClick={() => setMoreOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="mobile-sheet-links">
              {navItems.slice(4).map(([to, k, Icon]) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => {
                    mark(false);
                    setMoreOpen(false);
                  }}
                >
                  <Icon aria-hidden="true" />
                  <span>{t(k)}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className={isTreeRoute ? "workspace workspace-tree" : "workspace"}>
        {saved && <p role="status">{t("done")}</p>}
        {pathname === "/" ? (
          <div className="home-hub">
            <section className="hero home-welcome">
              <div className="home-welcome-text">
                <div className="home-family-row">
                  {f.logoMediaId && (
                    <img
                      className="avatar"
                      alt={t("familyLogo")}
                      src={"/api/v1/media/" + f.logoMediaId}
                    />
                  )}
                  <div>
                    <span className="role-badge">
                      {t(admin ? "administrator" : "viewer")}
                    </span>
                    <h1>
                      {(zh ? f.nameZh : f.nameEn) || f.nameZh || f.nameEn}
                    </h1>
                  </div>
                </div>
                {((zh ? f.descriptionZh : f.descriptionEn) ||
                  f.descriptionZh ||
                  f.descriptionEn) && (
                  <p>
                    {(zh ? f.descriptionZh : f.descriptionEn) ||
                      f.descriptionZh ||
                      f.descriptionEn}
                  </p>
                )}
                <div className="actions">{admin && list && add}</div>
              </div>
              <Grove />
            </section>

            <div className="bento-grid">
              <article className="panel bento-card">
                <div className="bento-card-head">
                  <Network className="bento-icon" aria-hidden="true" />
                  <h2>{t("keepExploring")}</h2>
                </div>
                <p>
                  {focusPerson ? t("centre") + " · " + t("tree") : t("empty")}
                </p>
                <div className="actions">
                  <Link className="primary" to="/tree">
                    {t("openTree")}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </div>
              </article>

              <article className="panel bento-card bento-kin">
                <div className="bento-card-head">
                  <HeartHandshake className="bento-icon" aria-hidden="true" />
                  <h2>{t("howToAddress")}</h2>
                </div>
                <p>{t("howToAddressHint")}</p>
                <div className="actions">
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      explorer.options.select(focusPerson?.id ?? "", "")
                    }
                  >
                    {t("startQuery")}
                    <ArrowRight aria-hidden="true" />
                  </button>
                </div>
              </article>
            </div>

            <div className="home-columns">
              <section className="panel">
                {people.data ? (
                  <Timeline context={context} />
                ) : (
                  <p role="status">{t("loading")}</p>
                )}
              </section>

              <section className="panel">
                <div className="section-head">
                  <h2>{t("familyMembers")}</h2>
                  {list && list.length > 0 && (
                    <Link to="/people">
                      {t("all")} · {list.length}
                    </Link>
                  )}
                </div>
                {!list ? (
                  <p role="status">{t("loading")}</p>
                ) : list.length ? (
                  <ul className="member-wall">
                    {list.slice(0, 12).map((p) => (
                      <li key={p.id} className="member-tile">
                        <Portrait p={p} s={s} label={label(p)} />
                        <div className="member-tile-info">
                          <Link to={"/people/" + p.id}>{label(p)}</Link>
                          <div className="member-tile-meta">
                            {p.gender && <span>{t(p.gender)}</span>}
                            {p.id === f.defaultFocusId && <small>◎</small>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t("empty")}</p>
                )}
              </section>
            </div>
          </div>
        ) : pathname === "/people" ? (
          <>
            <div className="page-header">
              <h1>{t("people")}</h1>
              {admin && list && add}
            </div>
            {list ? (
              <Explore {...explorer} />
            ) : (
              <p role="status">{t("loading")}</p>
            )}
          </>
        ) : [
            "/memories",
            "/stories",
            "/events",
            "/admin/stories",
            "/admin/events",
            "/admin/media",
          ].includes(pathname) || /^\/stories\/[a-f0-9-]+$/.test(pathname) ? (
          <Suspense fallback={<p>{t("loading")}</p>}>
            <Memories c={context} />
          </Suspense>
        ) : admin && transferRoute ? (
          <Suspense fallback={<p>{t("loading")}</p>}>
            <Transfer s={s} />
          </Suspense>
        ) : admin &&
          [
            "/admin/records",
            "/admin/audit",
            "/admin/trash",
            "/admin/maintenance",
          ].includes(pathname) ? (
          <Suspense fallback={<p>{t("loading")}</p>}>
            <Records key={pathname} s={s} />
          </Suspense>
        ) : admin && pathname === "/admin" ? (
          <section className="admin-hub">
            <h1>{t("admin")}</h1>
            <div className="admin-grid">
              <article className="panel admin-card">
                <div className="bento-card-head">
                  <UsersRound className="bento-icon" aria-hidden="true" />
                  <h2>{t("adminPeopleGroup")}</h2>
                </div>
                <div className="actions">
                  {add}
                  <Link className="secondary" to="/admin/relationships">
                    {t("manageLinks")}
                  </Link>
                </div>
              </article>

              <article className="panel admin-card">
                <div className="bento-card-head">
                  <BookOpen className="bento-icon" aria-hidden="true" />
                  <h2>{t("adminContentGroup")}</h2>
                </div>
                <div className="actions">
                  <Link className="secondary" to="/admin/kinship">
                    {t("override")}
                  </Link>
                  <Link className="secondary" to="/admin/stories">
                    {t("story")}
                  </Link>
                  <Link className="secondary" to="/admin/events">
                    {t("event")}
                  </Link>
                  <Link className="secondary" to="/admin/media">
                    {t("media")}
                  </Link>
                </div>
              </article>

              <article className="panel admin-card">
                <div className="bento-card-head">
                  <Database className="bento-icon" aria-hidden="true" />
                  <h2>{t("adminDataGroup")}</h2>
                </div>
                <div className="actions">
                  <Link className="secondary" to="/admin/data">
                    {t("transfer")}
                  </Link>
                  <Link className="secondary" to="/admin/maintenance">
                    {t("capacity")}
                  </Link>
                </div>
              </article>

              <article className="panel admin-card">
                <div className="bento-card-head">
                  <History className="bento-icon" aria-hidden="true" />
                  <h2>{t("adminSystemGroup")}</h2>
                </div>
                <div className="actions">
                  <Link className="secondary" to="/admin/settings">
                    {t("familySettings")}
                  </Link>
                  <Link className="secondary" to="/admin/audit">
                    {t("audit")}
                  </Link>
                  <Link className="secondary" to="/admin/trash">
                    {t("trash")}
                  </Link>
                </div>
              </article>
            </div>
          </section>
        ) : admin &&
          list &&
          ["/admin/settings", "/admin/people/new"].includes(pathname) ? (
          <Editor
            key={pathname}
            session={s}
            settings={f}
            adding={pathname.endsWith("/new")}
            existing={list}
            done={async (id, anchor) => {
              if (pathname === "/admin/settings") return done();
              await queries.invalidateQueries();
              // A slow graph refresh must not override a more recent navigation.
              if (window.location.pathname !== pathname) return;
              if (anchor) explorer.options.openTree({ anchor, relationId: id });
              else if (!list.length) explorer.options.openTree({ anchor: id });
              else navigate("/people/" + id);
              mark(true);
            }}
          />
        ) : list ? (
          <Explore {...explorer} />
        ) : (
          <p role="status">{t("loading")}</p>
        )}
      </div>
    </div>
  );
}
export function App() {
  const { t } = useTranslation(),
    navigate = useNavigate();
  const [session, set] = useState<Session>(),
    [checking, check] = useState(true),
    [error, setError] = useState<unknown>(),
    [expired, showExpired] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null),
    validation = useRef<Promise<Session> | null>(null),
    pending = useRef<Session | undefined>(undefined);
  const from = useRef(safePath(location.pathname));
  function end(expired: boolean) {
    validation.current = null;
    reset();
    set(undefined);
    showExpired(expired);
    check(false);
    setError(null);
    navigate("/login", { replace: true });
  }
  async function validate(background = false) {
    if (pending.current) return;
    // A routine poll must not collapse the document or steal input focus.
    // If the previous check has stalled for a full interval, cover private data.
    if (background && validation.current) {
      check(true);
      return;
    }
    if (!background) check(true);
    const request = api<Session>("auth/session");
    validation.current = request;
    try {
      const active = await request;
      if (validation.current !== request) return;
      const sameSession =
        session?.csrfToken === active.csrfToken && session.role === active.role;
      if (!sameSession) reset();
      set(active);
      if (sameSession) {
        await queries.invalidateQueries();
        if (validation.current !== request) return;
      }
      setError(null);
      check(document.hidden);
    } catch (err) {
      if (validation.current === request && err instanceof Failure) {
        if (["AUTH_REQUIRED", "SESSION_EXPIRED"].includes(err.code))
          end(err.code === "SESSION_EXPIRED");
        else {
          setError(err);
          check(false);
        }
      }
    } finally {
      if (validation.current === request) validation.current = null;
    }
  }
  const refresh = useEffectEvent(
    (background = false) => void validate(background),
  );
  useEffect(() => {
    const expire = () => end(true);
    const visibility = () => {
      if (document.hidden) check(true);
      else refresh();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const bc =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("fr")
        : null;
    channel.current = bc;
    if (bc)
      bc.onmessage = (event) =>
        event.data === "logout" ? expire() : refresh();
    const sync = (e: StorageEvent) => {
      if (e.key === "fr.signal") refresh();
    };
    window.addEventListener("storage", sync);
    window.addEventListener("expired", expire);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", visibility);
    refresh();
    const timer = setInterval(() => {
      if (!document.hidden && location.pathname !== "/login") refresh(true);
    }, 60000);
    return () => {
      validation.current = null;
      clearInterval(timer);
      bc?.close();
      window.removeEventListener("storage", sync);
      window.removeEventListener("expired", expire);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  function signal(event: string) {
    if (channel.current) channel.current.postMessage(event);
    else save("signal", crypto.randomUUID());
  }
  async function logout() {
    const current = pending.current ?? session;
    if (!current) return;
    pending.current = current;
    end(false);
    check(true);
    try {
      await api("auth/logout", current, {});
      pending.current = undefined;
      signal("logout");
    } catch (err) {
      if (
        err instanceof Failure &&
        ["AUTH_REQUIRED", "SESSION_EXPIRED"].includes(err.code)
      )
        pending.current = undefined;
      else setError(new Failure("unconfirmed"));
    } finally {
      check(false);
    }
  }
  return (
    <>
      <a href="#main" className="skip">
        {t("skip")}
      </a>
      <Header logout={session && !checking ? logout : undefined} />
      {error ? (
        <main id="main">
          <ErrorBox error={error} />
          <button onClick={() => (pending.current ? logout() : validate())}>
            {t("retry")}
          </button>
        </main>
      ) : session ? (
        <main id="main" hidden={checking}>
          <Family key={session.role + session.csrfToken} s={session} />
        </main>
      ) : checking ? (
        <main role="status">{t("loading")}</main>
      ) : (
        <Login
          expired={expired}
          enter={(s) => {
            validation.current = null;
            reset();
            set(s);
            navigate(from.current, { replace: true });
            from.current = "/";
            signal("refresh");
          }}
        />
      )}
    </>
  );
}
