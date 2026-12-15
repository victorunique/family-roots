import { useTranslation } from "react-i18next";
import { type PersonInput, type Person } from "../../../packages/domain";
import {
  type PartialDate,
  age,
  zodiac,
  displayDate,
  localDay,
} from "../../../packages/domain/date";
import {
  defaultVisibility,
  fields,
  type Field,
} from "../../../packages/domain/graph";
import { Fragment } from "react";
import { Lock } from "lucide-react";
export function DateEditor({
  value: d,
  set,
}: {
  value: PartialDate | undefined;
  set: (next: PartialDate | undefined) => void;
}) {
  const { t } = useTranslation();
  const types = {
    exact: { date: "" },
    year: { year: 0 },
    month: { year: 0, month: 0 },
    month_day: { month: 0, day: 0 },
    approximate: { from: "", to: "", original: "" },
    range: { from: "", to: "", original: "" },
    unknown: { original: "" },
  };
  type Kind = keyof typeof types;
  const parts = d ? Object.keys(types[d.kind]) : [];
  return (
    <>
      <select
        aria-label={t("precision")}
        value={d?.kind ?? ""}
        onChange={(e) => {
          const kind = e.target.value as Kind;
          set(kind ? ({ ...types[kind], kind } as PartialDate) : undefined);
        }}
      >
        <option value="">—</option>
        {Object.keys(types).map((k) => (
          <option key={k} value={k}>
            {t(k)}
          </option>
        ))}
      </select>
      {d &&
        parts.map((key) => {
          const n = ["year", "month", "day"].includes(key);
          return (
            <label key={key}>
              {t(key === "month" ? "monthNumber" : key)}
              <input
                type={n ? "number" : key === "original" ? "text" : "date"}
                min={n ? 1 : undefined}
                value={String(Reflect.get(d, key) || "")}
                onChange={(e) =>
                  set({
                    ...d,
                    [key]: n ? Number(e.target.value) : e.target.value,
                  })
                }
              />
            </label>
          );
        })}
    </>
  );
}
export function Details({
  value: p,
  set,
}: {
  value: PersonInput;
  set: (v: PersonInput) => void;
}) {
  const { t } = useTranslation();
  const update = (field: Field, v: unknown) => set({ ...p, [field]: v });
  return (
    <details>
      <summary>{t("details")}</summary>
      {p.gender === "other" && (
        <label>
          {t("genderLabel")}
          <input
            value={p.genderLabel ?? ""}
            onChange={(e) => set({ ...p, genderLabel: e.target.value })}
          />
        </label>
      )}
      {fields
        .filter((k) => k !== "gender" && k !== "surname")
        .map((k) => (
          <div key={k} className="detail-field">
            <div className="detail-field-head">
              <span className="detail-label">{t(k)}</span>
              <label className="check privacy-check">
                <input
                  type="checkbox"
                  checked={
                    (p.visibility[k] ?? defaultVisibility(k)) === "admin"
                  }
                  onChange={(e) =>
                    set({
                      ...p,
                      visibility: {
                        ...p.visibility,
                        [k]: e.target.checked ? "admin" : "family",
                      },
                    })
                  }
                />
                <Lock aria-hidden="true" />
                {t("privateField")}
              </label>
            </div>
            {k === "lifeStatus" ? (
              <select
                aria-label={t(k)}
                value={p[k] ?? "unknown"}
                onChange={(e) => update(k, e.target.value)}
              >
                {["unknown", "living", "deceased"].map((status) => (
                  <option key={status} value={status}>
                    {t(status)}
                  </option>
                ))}
              </select>
            ) : k === "birthDate" || k === "deathDate" ? (
              <DateEditor value={p[k]} set={(v) => update(k, v)} />
            ) : k === "biography" ? (
              <textarea
                maxLength={4096}
                aria-label={t(k)}
                value={p[k] ?? ""}
                onChange={(e) => update(k, e.target.value)}
              />
            ) : k === "nicknames" ? (
              <input
                aria-label={t(k)}
                defaultValue={p[k]?.join(", ")}
                onChange={(e) =>
                  update(
                    k,
                    e.target.value
                      .split(/[,，]/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
                }
              />
            ) : (
              <input
                aria-label={t(k)}
                value={p[k] ?? ""}
                onChange={(e) => update(k, e.target.value)}
              />
            )}
          </div>
        ))}
    </details>
  );
}
export function Profile({ p, zone }: { p: Person; zone: string }) {
  const { t, i18n } = useTranslation();
  const years = age(
    p.birthDate,
    p.lifeStatus === "living"
      ? { kind: "exact", date: localDay(zone, new Date()) }
      : p.lifeStatus === "deceased"
        ? p.deathDate
        : undefined,
  );
  const signs = zodiac(p.birthDate);
  return (
    <dl className="profile">
      {fields.map((k) => {
        const v = p[k];
        if (!v || (Array.isArray(v) && !v.length)) return null;
        const text =
          typeof v === "string"
            ? k === "gender"
              ? p.genderLabel || t(v)
              : k === "lifeStatus"
                ? t(v)
                : v
            : Array.isArray(v)
              ? v.join(" · ")
              : displayDate(v, i18n.language);
        return (
          <Fragment key={k}>
            <dt>{t(k)}</dt>
            <dd>
              {text}{" "}
              {p.visibility?.[k] === "admin" && (
                <span className="visibility-pill">
                  <Lock aria-hidden="true" />
                  {t("privateField")}
                </span>
              )}
            </dd>
          </Fragment>
        );
      })}
      {years && (
        <>
          <dt>{t(p.lifeStatus === "deceased" ? "ageDeath" : "age")}</dt>
          <dd>{years}</dd>
        </>
      )}
      {!!signs.length && (
        <>
          <dt>{t("zodiac")}</dt>
          <dd>{signs.map((k) => t(k)).join(" / ")}</dd>
        </>
      )}
    </dl>
  );
}
