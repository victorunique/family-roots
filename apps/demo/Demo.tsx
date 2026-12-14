import { useState } from "react";
import { useTranslation } from "react-i18next";
import { resolvePair } from "../../packages/kinship";
import { Grove } from "../web/src/Grove";
const names = [
  ["林远", "Rowan"],
  ["周兰", "Lily"],
  ["林杉", "Ash"],
  ["林月", "May"],
  ["赵宁", "Nora"],
  ["林桃", "Peach"],
];
const original = names.map(([zh, en], i) => ({
  id: String(i),
  nameZh: zh!,
  nameEn: en!,
  gender: i === 0 || i === 2 ? ("male" as const) : ("female" as const),
  version: 1,
}));
const relations = ["02", "03", "12", "13", "25", "45"].map((id) => ({
  type: "parent" as const,
  version: 1,
  id,
  parentId: id[0]!,
  childId: id[1]!,
  status: "current" as const,
  certainty: "confirmed" as const,
  visibility: "family" as const,
  kind: "biological" as const,
}));
export function Demo() {
  const { t, i18n } = useTranslation(),
    [people, set] = useState(original),
    [a, from] = useState("5"),
    [b, to] = useState("0"),
    [edit, select] = useState("");
  const key = i18n.language === "zh-CN" ? "nameZh" : "nameEn";
  const answer = resolvePair({ people, relations, overrides: [] }, a, b);
  return (
    <>
      <header>
        <span className="brand">
          <img width="40" alt="" src="/mark.svg" />
          FamilyRoots
        </span>
        <button
          onClick={() =>
            i18n.changeLanguage(key === "nameZh" ? "en-GB" : "zh-CN")
          }
        >
          {t("language")}
        </button>
      </header>
      <main>
        <div className="hero">
          <div>
            <small>FamilyRoots Demo</small>
            <h1>{t("tree")}</h1>
            <p>{t("demoLabel")}</p>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  set(original);
                  select("");
                  from("5");
                  to("0");
                }}
              >
                {t("demoReset")}
              </button>
              <a href="/deploy.txt">{t("deploy")}</a>
            </div>
          </div>
          <Grove />
        </div>
        <div className="panel">
          <div className="pickers">
            {[a, b].map((id, i) => (
              <label key={i}>
                {t(i ? "target" : "speaker")}
                <select
                  value={id}
                  onChange={(e) => (i ? to : from)(e.target.value)}
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p[key]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {[answer.forward, answer.reverse].map((dir, i) => (
            <div key={i} className="row">
              <strong>
                {people[Number(i ? b : a)]![key]} →{" "}
                {people[Number(i ? a : b)]![key]}
              </strong>
              {dir.candidates.map((r) => (
                <span key={r.relationKey}>
                  {r.standard} · {r.pinyin} · {r.english}
                </span>
              ))}
            </div>
          ))}
        </div>
        <h2>{t("people")}</h2>
        {people.map((p) => (
          <div key={p.id} className="row">
            <span className="avatar">{p[key][0]}</span>
            {edit === p.id ? (
              <input
                aria-label={t(key)}
                maxLength={100}
                value={p[key]}
                onChange={(e) =>
                  set(
                    people.map((x) =>
                      x === p ? { ...p, [key]: e.target.value } : x,
                    ),
                  )
                }
              />
            ) : (
              <b>
                {p.nameZh} · {p.nameEn}
              </b>
            )}
            <button onClick={() => select(edit === p.id ? "" : p.id)}>
              {t(edit === p.id ? "save" : "edit")}
            </button>
          </div>
        ))}
      </main>
    </>
  );
}
