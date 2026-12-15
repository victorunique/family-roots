import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Person, PersonInput } from "../../../packages/domain";
import {
  displayName,
  search,
  type Relation,
} from "../../../packages/domain/graph";
import type { PartialDate } from "../../../packages/domain/date";
import { DateEditor } from "./Details";

export const roles = ["parent", "partner", "child", "sibling"] as const;
// The role always describes the other person relative to the selected person.
export type RelativeRole = (typeof roles)[number];
export type LinkDraft = {
  role: RelativeRole | "";
  kind: Relation["kind"];
  status: Exclude<Relation, { type: "sibling" }>["status"];
  order: Extract<Relation, { type: "sibling" }>["relativeOrder"];
  visibility: Relation["visibility"];
  certainty: Relation["certainty"];
  startDate: PartialDate | undefined;
  endDate: PartialDate | undefined;
};
const kinds = {
  partner: ["marriage", "partnership", "unknown"],
  sibling: ["unknown", "full", "half"],
  parent: ["biological", "adoptive", "step", "guardian", "unknown"],
} as const;
const flip = (order: LinkDraft["order"]) =>
  order === "a_older" ? "b_older" : order === "b_older" ? "a_older" : order;

export function linkDraft(
  role: LinkDraft["role"] = "",
  anchor?: string,
  old?: Relation,
): LinkDraft {
  if (old)
    role =
      old.type === "parent"
        ? old.parentId === anchor
          ? "child"
          : "parent"
        : old.type;
  return {
    role,
    kind:
      old?.kind ??
      (role === "partner"
        ? "marriage"
        : role === "sibling"
          ? "unknown"
          : "biological"),
    status: old && old.type !== "sibling" ? old.status : "current",
    order:
      old?.type === "sibling"
        ? old.aId === anchor
          ? old.relativeOrder
          : flip(old.relativeOrder)
        : "unknown",
    visibility: old?.visibility ?? "family",
    certainty: old?.certainty ?? "confirmed",
    startDate: old && old.type !== "sibling" ? old.startDate : undefined,
    endDate: old && old.type !== "sibling" ? old.endDate : undefined,
  };
}

export function linkBody(
  anchor: string,
  other: string | PersonInput,
  draft: LinkDraft,
) {
  const {
    role,
    kind,
    status,
    order,
    visibility,
    certainty,
    startDate,
    endDate,
  } = draft;
  if (!role) throw new Error("Missing relative role");
  const id = typeof other === "string" ? other : "new";
  const common = {
    kind,
    visibility,
    certainty,
    ...(typeof other === "string" ? {} : { newPerson: other }),
  };
  if (role === "sibling")
    return {
      ...common,
      type: role,
      aId: anchor,
      bId: id,
      relativeOrder: order,
    };
  const period = { ...common, status, startDate, endDate };
  if (role === "partner")
    return { ...period, type: role, aId: anchor, bId: id };
  return {
    ...period,
    type: "parent",
    parentId: role === "parent" ? id : anchor,
    childId: role === "child" ? id : anchor,
  };
}

export function PersonSearch({
  people,
  value,
  choose,
}: {
  people: Person[];
  value: string;
  choose: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [query, set] = useState("");
  const matches = search(people, query);
  return (
    <>
      <label>
        {t("search")}
        <input
          type="search"
          value={query}
          onChange={(e) => {
            set(e.target.value);
            choose("");
          }}
        />
      </label>
      <label>
        {t("person")}
        <select required value={value} onChange={(e) => choose(e.target.value)}>
          <option value="">{t(matches.length ? "select" : "none")}</option>
          {matches.map((p) => (
            <option key={p.id} value={p.id}>
              {displayName(p, i18n.language) || t("relative")} ·{" "}
              {p.id.slice(-5)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function RelativeFields({
  value: d,
  set,
  anchor,
  locked = false,
}: {
  value: LinkDraft;
  set: (draft: LinkDraft) => void;
  anchor: string;
  locked?: boolean;
}) {
  const { t } = useTranslation();
  const choices =
    d.role === "partner"
      ? kinds.partner
      : d.role === "sibling"
        ? kinds.sibling
        : kinds.parent;
  function field(
    key: "kind" | "order" | "status" | "certainty" | "visibility",
    options: readonly string[],
    labels: readonly string[] = options,
  ) {
    return (
      <label>
        {key === "order"
          ? t("ageOfAnchor", { name: anchor })
          : t(key === "kind" ? "type" : key)}
        <select
          value={d[key]}
          onChange={(e) => set({ ...d, [key]: e.target.value })}
        >
          {options.map((k, i) => (
            <option key={k} value={k}>
              {t(k === "step" ? "stepParent" : labels[i]!)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="relative-fields">
      <label>
        {t("relativeRole", { name: anchor || t("person") })}
        <select
          required
          disabled={locked}
          value={d.role}
          onChange={(e) =>
            set({
              ...linkDraft(e.target.value as RelativeRole),
              visibility: d.visibility,
              certainty: d.certainty,
            })
          }
        >
          <option value="" disabled>
            {t("chooseRelationship")}
          </option>
          {roles.map((k) => (
            <option key={k} value={k}>
              {t(k === "partner" ? "spousePartner" : k)}
            </option>
          ))}
        </select>
      </label>
      {d.role && (
        <>
          <div className="relative-grid">
            {field("kind", choices)}
            {d.role === "sibling"
              ? field(
                  "order",
                  ["unknown", "a_older", "b_older", "same"],
                  ["unknown", "older", "younger", "same"],
                )
              : field(
                  "status",
                  d.role === "partner"
                    ? [
                        "current",
                        "separated",
                        "divorced",
                        "widowed",
                        "ended",
                        "unknown",
                      ]
                    : ["current", "historical", "unknown"],
                )}
          </div>
          <details>
            <summary>
              {t("linkSettings")} ·{" "}
              {t(d.visibility === "admin" ? "onlyAdmin" : "shared")}
            </summary>
            {field(
              "visibility",
              ["family", "admin"],
              ["shared", "privateField"],
            )}
            {field("certainty", ["confirmed", "reported", "uncertain"])}
            {d.role !== "sibling" &&
              (["startDate", "endDate"] as const).map((k) => (
                <fieldset key={k}>
                  <legend>{t(k)}</legend>
                  <DateEditor value={d[k]} set={(v) => set({ ...d, [k]: v })} />
                </fieldset>
              ))}
          </details>
        </>
      )}
    </div>
  );
}

export function LinkPreview({
  draft,
  anchor,
  other,
}: {
  draft: LinkDraft;
  anchor: string;
  other: string;
}) {
  const { t } = useTranslation();
  if (!draft.role || !anchor || !other) return null;
  return (
    <p className="link-preview" role="status">
      {t("preview_" + draft.role, { anchor, other })} ·{" "}
      {t(draft.kind === "step" ? "stepParent" : draft.kind)}
      {draft.visibility === "admin" && <> · {t("onlyAdmin")}</>}
    </p>
  );
}
