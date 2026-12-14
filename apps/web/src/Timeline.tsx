import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Meta, Person, Session } from "../../../packages/domain";
import { anniversary, type Memory } from "../../../packages/domain/memory";
import {
  bounds,
  localDay,
  type PartialDate,
} from "../../../packages/domain/date";
import { api } from "./api";
import { ErrorBox } from "./Forms";
export type Context = {
  s: Session;
  people: Person[];
  label: (p: Person) => string;
  zone: string;
};
export function useMemories(s: Session, enabled = true) {
  return useQuery({
    queryKey: ["memories", s.role],
    enabled,
    staleTime: 15000,
    queryFn: async () => {
      const items: Memory[] = [];
      let query = "";
      do {
        const meta: Meta = { requestId: "" };
        const rows = await api<Memory[]>(
          "memories" + query,
          s,
          undefined,
          "GET",
          undefined,
          undefined,
          meta,
        );
        if (!Array.isArray(rows)) throw new Error();
        items.push(...rows);
        query = meta.nextCursor
          ? "?cursor=" + meta.nextCursor + "&revision=" + meta.graphRevision
          : "";
      } while (query);
      return items;
    },
  });
}
export function dateLabel(d?: PartialDate) {
  if (!d) return "";
  switch (d.kind) {
    case "month_day":
      return d.month + " / " + d.day;
    case "month":
      return d.year + "-" + String(d.month).padStart(2, "0");
    case "year":
      return String(d.year);
    case "exact":
      return d.date;
    case "unknown":
      return d.original ?? "";
    default:
      return (d.kind === "approximate" ? "≈ " : "") + d.from + " – " + d.to;
  }
}
export function Portrait({
  s,
  p,
  label,
}: {
  s: Session;
  p: Person;
  label: string;
}) {
  const { data } = useMemories(s);
  const avatar = data?.find(
    (m) => m.avatar && m.mime?.startsWith("image/") && m.people.includes(p.id),
  );
  return avatar ? (
    <img
      loading="lazy"
      className="avatar"
      alt=""
      src={"/api/v1/media/" + avatar.id}
    />
  ) : (
    <span className="avatar">{Array.from(label)[0]}</span>
  );
}
export function Timeline({
  context: c,
  person,
}: {
  context: Context;
  person?: string;
}) {
  const { t, i18n } = useTranslation(),
    { data, error } = useMemories(c.s),
    [days, choose] = useState(30);
  if (error) return <ErrorBox error={error} />;
  const today = localDay(c.zone, new Date());
  const rows: { when: string; name: string; id: string; undated?: boolean }[] =
    [];
  function insert(
    id: string,
    name: string,
    date: PartialDate | undefined,
    annual: boolean,
  ) {
    if (person)
      rows.push({
        id,
        name,
        when: dateLabel(date) || t("unknown"),
        undated: !bounds(date),
      });
    else {
      const next = anniversary(date, today, days, annual);
      if (next)
        rows.push({
          id,
          name: name + (next.adjusted ? " · " + t("leapAdjusted") : ""),
          when: next.date,
        });
    }
  }
  for (const p of c.people) {
    if (person && p.id !== person) continue;
    if (p.birthDate && (person || p.lifeStatus !== "deceased"))
      insert(
        p.id + "b",
        c.label(p) +
          " · " +
          t("birth") +
          (person ? " · " + t("fromProfile") : ""),
        p.birthDate,
        true,
      );
    if (p.deathDate)
      insert(
        p.id + "d",
        c.label(p) +
          " · " +
          t("death") +
          (person ? " · " + t("fromProfile") : ""),
        p.deathDate,
        true,
      );
  }
  for (const m of data ?? []) {
    if (m.kind !== "event" || (person && !m.people.includes(person))) continue;
    insert(
      m.id,
      ((i18n.language === "zh-CN" ? m.titleZh : m.titleEn) ||
        m.titleZh ||
        m.titleEn ||
        t(m.category)) +
        " · " +
        c.people
          .filter((p) => m.people.includes(p.id))
          .map(c.label)
          .join(", "),
      m.date,
      ["birth", "death", "wedding"].includes(m.category),
    );
  }
  const sorted = rows.sort(
    (a, b) =>
      Number(!!a.undated) - Number(!!b.undated) || a.when.localeCompare(b.when),
  );
  return (
    <section>
      <div className="actions">
        <h2>{t(person ? "event" : "upcoming")}</h2>
        {!person && (
          <select
            aria-label={t("upcoming")}
            value={days}
            onChange={(e) => choose(Number(e.target.value))}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                {t("within", { n })}
              </option>
            ))}
          </select>
        )}
      </div>
      {!rows.length && <p>{t(data ? "emptyList" : "loading")}</p>}
      {sorted.map((row, i) => (
        <div key={row.id}>
          {row.undated && !sorted[i - 1]?.undated && (
            <h3>{t("timeUnknown")}</h3>
          )}
          <div className="row">
            <time>{row.when}</time>
            {row.name}
          </div>
        </div>
      ))}
      {person && <Link to={"/memories?person=" + person}>{t("memories")}</Link>}
    </section>
  );
}
export const order = (m: Memory) => bounds(m.date)?.[0] ?? "9999-99-99";
