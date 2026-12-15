import { useState, useRef, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import {
  type Settings,
  type Session,
  type PersonInput,
  gender,
  settingsInput,
  personInput,
} from "../../../packages/domain";
import { displayName, sameName } from "../../../packages/domain/graph";
import { api, Failure } from "./api";
import {
  LinkPreview,
  linkBody,
  linkDraft,
  PersonSearch,
  RelativeFields,
} from "./RelativeFields";
import { Grove } from "./Grove";
export function ErrorBox({ error }: { error: unknown }) {
  const { t, i18n } = useTranslation();
  if (!error) return null;
  const code = error instanceof Failure ? error.code : "UNAVAILABLE";
  return (
    <div role="alert">
      {t(i18n.exists(code) ? code : "UNAVAILABLE", {
        n: error instanceof Failure ? error.delay : 0,
      })}
      {code === "VERSION_CONFLICT" && (
        <button type="button" onClick={() => location.reload()}>
          {t("reload")}
        </button>
      )}
    </div>
  );
}
export function Login({
  enter,
  expired,
}: {
  enter: (s: Session) => void;
  expired: boolean;
}) {
  const { t } = useTranslation();
  const [visible, show] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(
      expired ? new Failure("SESSION_EXPIRED") : null,
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      fields = new FormData(form);
    setBusy(true);
    setError(null);
    try {
      const session = await api<Session>("auth/login", undefined, {
        passcode: fields.get("passcode"),
        rememberMe: fields.has("remember"),
      });
      form.reset();
      enter(session);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="welcome" id="main">
      <section className="art">
        <h1>
          {t("motto")}
          <br />
          <em>{t("roots")}</em>
        </h1>
        <Grove />
      </section>
      <section className="panel signin">
        <span className="key">
          <KeyRound size={25} />
        </span>
        <h2>{t("welcome")}</h2>
        <p>{t("intro")}</p>
        <form onSubmit={submit}>
          <label htmlFor="passcode">{t("password")}</label>
          <div className="password">
            <input
              id="passcode"
              name="passcode"
              type={visible ? "text" : "password"}
              placeholder={t("prompt")}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
            <button
              type="button"
              className="icon"
              aria-label={t(visible ? "hide" : "show")}
              onClick={() => show(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <label className="check">
            <input type="checkbox" name="remember" />
            {t("remember")}
          </label>
          <small>{t("duration")}</small>
          <ErrorBox error={error} />
          <button className="primary full" disabled={busy}>
            {t(busy ? "loading" : "login")}
            <ArrowRight size={19} />
          </button>
        </form>
        <p className="hint">
          <LockKeyhole size={15} />
          {t("help")}
        </p>
      </section>
    </main>
  );
}
export const blank: PersonInput = {
  givenNames: "",
  surname: "",
  gender: "unknown",
  unknown: false,
  visibility: { gender: "family" },
};
export function PersonFields({
  value: p,
  set,
  optional = false,
}: {
  optional?: boolean;
  value: PersonInput;
  set: (v: PersonInput) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="person-names">
        {(["givenNames", "surname"] as const).map((key) => (
          <label key={key}>
            {t(key)}
            <input
              required={
                !p.unknown && (!optional || !!(p.givenNames || p.surname))
              }
              disabled={p.unknown}
              maxLength={200}
              value={p[key]}
              onChange={(e) => set({ ...p, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label className="check">
        <input
          type="checkbox"
          disabled={p.unknown}
          checked={p.visibility.surname === "admin"}
          onChange={(e) =>
            set({
              ...p,
              visibility: {
                ...p.visibility,
                surname: e.target.checked ? "admin" : "family",
              },
            })
          }
        />
        {t("protectSurname")}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={p.unknown}
          onChange={(e) =>
            set({
              ...p,
              unknown: e.target.checked,
              givenNames: "",
              surname: "",
            })
          }
        />
        {t("unnamed")}
      </label>
      <label>
        {t("gender")}
        <select
          value={p.gender}
          onChange={(e) => set({ ...p, gender: gender.parse(e.target.value) })}
        >
          {gender.options.map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={p.visibility.gender === "admin"}
          onChange={(e) =>
            set({
              ...p,
              visibility: {
                ...p.visibility,
                gender: e.target.checked ? "admin" : "family",
              },
            })
          }
        />
        {t("protect")}
      </label>
    </>
  );
}
import { useMemories } from "./Timeline";
import { Details } from "./Details";
import type { Person } from "../../../packages/domain";
export function Editor({
  person,
  existing = [],
  session,
  settings,
  done,
  adding = false,
}: {
  session: Session;
  settings: Settings;
  done: (id: string, anchor?: string) => void | Promise<void>;
  adding?: boolean;
  person?: Person;
  existing?: Person[];
}) {
  const { t, i18n } = useTranslation();
  const setup = !settings.initialized;
  const [attach, setAttach] = useState(false);
  const [anchorId, choose] = useState("");
  const [draft, setDraft] = useState(() => linkDraft());
  const anchor = existing.find((x) => x.id === anchorId);
  const name = (x: Person | PersonInput) =>
    displayName(x, i18n.language) || t("relative");
  const options = useMemories(session, !adding && !setup);
  const [step, go] = useState(adding ? 3 : 1);
  const [p, set] = useState<PersonInput>(() => {
      if (!person) return blank;
      const { id: _id, version: _v, ...attrs } = person;
      return {
        ...blank,
        ...attrs,
        surname: attrs.surname ?? "",
        unknown: !attrs.givenNames && !attrs.surname,
      };
    }),
    [focus, focusFirst] = useState(true);
  const [s, change] = useState({
    nameZh: settings.nameZh,
    defaultFocusId: settings.defaultFocusId ?? null,
    logoMediaId: settings.logoMediaId ?? null,
    nameEn: settings.nameEn,
    descriptionZh: settings.descriptionZh,
    descriptionEn: settings.descriptionEn,
    timezone: setup
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : settings.timezone,
  });
  const [error, setError] = useState<unknown>(),
    [busy, saving] = useState(false);
  const attempt = useRef({ key: "", hash: "" });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!adding && !settingsInput.safeParse(s).success) {
      setError(new Failure("INVALID_INPUT"));
      return;
    }
    if (setup && step < 3) {
      go(step + 1);
      return;
    }
    const create = adding || p.unknown || p.givenNames || p.surname;
    if (create && !personInput.safeParse(p).success) {
      setError(new Failure("INVALID_INPUT"));
      return;
    }
    if (
      adding &&
      !person &&
      existing.some((x) => sameName(p, x)) &&
      !window.confirm(t("duplicate"))
    )
      return;
    if (attach && (!anchor || !draft.role)) return;
    const body = attach
      ? linkBody(anchorId, p, draft)
      : adding
        ? {
            ...p,
            ...(person
              ? {
                  birthDate: p.birthDate ?? null,
                  deathDate: p.deathDate ?? null,
                }
              : {}),
          }
        : { ...s, ...(create ? { firstPerson: p, focusFirst: focus } : {}) };
    const hash = JSON.stringify(body);
    if (attempt.current.hash !== hash)
      attempt.current = { hash, key: crypto.randomUUID() };
    saving(true);
    try {
      const receipt = await api<{ id: string }>(
        attach
          ? "relationships"
          : person
            ? "people/" + person.id
            : adding
              ? "people"
              : "settings",
        session,
        body,
        adding && !person ? "POST" : "PATCH",
        adding ? person?.version : settings.version,
        attempt.current.key,
      );
      await done(receipt.id, attach ? anchorId : undefined);
    } catch (err) {
      setError(err);
    } finally {
      saving(false);
    }
  }
  return (
    <section className="panel editor">
      {setup && (
        <>
          <small>{t("step", { n: step })}</small>
          <progress max="3" value={step} />
        </>
      )}
      <h1>
        {t(
          person ? "edit" : adding ? "add" : setup ? "setup" : "familySettings",
        )}
      </h1>
      <form onSubmit={submit}>
        {step === 1 && (
          <>
            <p>{t("one")}</p>
            {(
              [
                "nameZh",
                "nameEn",
                "descriptionZh",
                "descriptionEn",
                "timezone",
              ] as const
            ).map((key) => (
              <label key={key}>
                {t(key === "timezone" ? "zone" : key.replace("name", "family"))}
                <input
                  list={key === "timezone" ? "zones" : undefined}
                  maxLength={key.startsWith("description") ? 2048 : 200}
                  value={s[key]}
                  onChange={(e) => change({ ...s, [key]: e.target.value })}
                />
              </label>
            ))}
            {!setup && (
              <>
                <label>
                  {t("centre")}
                  <select
                    value={s.defaultFocusId ?? ""}
                    onChange={(e) =>
                      change({ ...s, defaultFocusId: e.target.value || null })
                    }
                  >
                    <option value="">—</option>
                    {existing.map((x) => (
                      <option key={x.id} value={x.id}>
                        {displayName(x, i18n.language) || t("relative")} ·{" "}
                        {x.id.slice(-5)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("familyLogo")}
                  <select
                    value={s.logoMediaId ?? ""}
                    onChange={(e) =>
                      change({ ...s, logoMediaId: e.target.value || null })
                    }
                  >
                    <option value="">—</option>
                    {options.data
                      ?.filter((m) => m.mime?.startsWith("image/"))
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.titleZh || x.titleEn || x.id.slice(-5)} ·{" "}
                          {t(
                            x.visibility === "family" ? "shared" : "onlyAdmin",
                          )}
                        </option>
                      ))}
                  </select>
                </label>
                <ErrorBox error={options.error} />
              </>
            )}
            <datalist id="zones">
              {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </datalist>
          </>
        )}
        {step === 2 && (
          <>
            <h2>
              <ShieldCheck />
              {t("privacy")}
            </h2>
            <p>{t("notice")}</p>
            <p>{t("storage")}</p>
          </>
        )}
        {step === 3 && (
          <>
            {setup && (
              <>
                <h2>{t("first")}</h2>
                <p>{t("later")}</p>
              </>
            )}
            <PersonFields optional={setup} value={p} set={set} />
            {adding && <Details value={p} set={set} />}
            {adding && !person && (existing.length > 0 || attach) && (
              <fieldset>
                <legend>{t("linkOptional")}</legend>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={attach}
                    onChange={(e) => setAttach(e.target.checked)}
                  />
                  {t("attachPerson")}
                </label>
                {attach && (
                  <>
                    <PersonSearch
                      people={existing}
                      value={anchorId}
                      choose={choose}
                    />
                    <RelativeFields
                      value={draft}
                      set={setDraft}
                      anchor={anchor ? name(anchor) : ""}
                    />
                    <LinkPreview
                      draft={draft}
                      anchor={anchor ? name(anchor) : ""}
                      other={
                        p.unknown || p.givenNames || p.surname ? name(p) : ""
                      }
                    />
                  </>
                )}
              </fieldset>
            )}
            {setup && Boolean(p.givenNames || p.surname || p.unknown) && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={focus}
                  onChange={(e) => focusFirst(e.target.checked)}
                />
                {t("focus")}
              </label>
            )}
          </>
        )}
        <ErrorBox error={error} />
        <div className="actions">
          {setup && step > 1 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                go(step - 1);
                setError(null);
              }}
            >
              <ArrowLeft />
              {t("back")}
            </button>
          )}
          <button
            key={step}
            type="submit"
            className="primary"
            disabled={busy || (attach && (!anchor || !draft.role))}
          >
            {t(
              busy ? "saving" : setup ? (step < 3 ? "next" : "finish") : "save",
            )}
            <ArrowRight />
          </button>
        </div>
      </form>
    </section>
  );
}
