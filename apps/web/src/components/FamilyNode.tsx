import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Plus, ChevronDown, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Person, Session } from "../../../../packages/domain";
import type { RelativeRole } from "../RelativeFields";
import { Portrait } from "../Timeline";

export type FamilyNodeData = {
  personId: string;
  person: Person;
  name: string;
  session: Session;
  kinship?: string | undefined;
  yearText?: string | undefined;
  genderText?: string | undefined;
  isFocus: boolean;
  isSelected: boolean;
  isDuplicate: boolean;
  detailed: boolean;
  isAdmin: boolean;
  isFolded: boolean;
  abSlot?: "A" | "B" | undefined;
  queryMode: boolean;
  onAddRelative?: ((personId: string, role: RelativeRole) => void) | undefined;
  onToggleFold?: ((personId: string) => void) | undefined;
};

const anchorPositions: readonly { role: RelativeRole; pos: string }[] = [
  { role: "parent", pos: "top" },
  { role: "partner", pos: "right" },
  { role: "child", pos: "bottom" },
  { role: "sibling", pos: "left" },
];

export function FamilyNode({ data }: NodeProps) {
  const { t } = useTranslation();
  const d = data as unknown as FamilyNodeData;
  const classes = [
    "fnode",
    d.detailed ? "fnode-detailed" : "fnode-compact",
    d.isFocus ? "is-focus" : "",
    d.isSelected ? "is-selected" : "",
    d.abSlot ? "is-ab" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} data-person-id={d.personId}>
      <Handle type="target" position={Position.Top} className="fnode-handle" />
      <Handle
        type="source"
        position={Position.Bottom}
        className="fnode-handle"
      />
      {d.abSlot && <span className="fnode-ab-badge">{d.abSlot}</span>}
      <div className="fnode-body">
        <Portrait p={d.person} label={d.name} s={d.session} />
        <div className="fnode-meta">
          <strong className="fnode-name" title={d.name}>
            {d.name}
          </strong>
          {d.kinship && <span className="fnode-kin">{d.kinship}</span>}
          {d.isFocus && <small className="fnode-tag">◎ {t("centre")}</small>}
          {d.isDuplicate && (
            <small className="fnode-tag">↗ {t("samePerson")}</small>
          )}
          {d.detailed && d.yearText && (
            <small className="fnode-sub">{d.yearText}</small>
          )}
          {d.detailed && d.genderText && (
            <small className="fnode-sub">{d.genderText}</small>
          )}
        </div>
      </div>
      {d.onToggleFold && (d.isSelected || d.isFolded) && (
        <button
          type="button"
          className="fnode-fold"
          aria-label={t(d.isFolded ? "unfold" : "fold")}
          title={t(d.isFolded ? "unfold" : "fold")}
          onClick={(e) => {
            e.stopPropagation();
            d.onToggleFold?.(d.personId);
          }}
        >
          {d.isFolded ? (
            <ChevronRight aria-hidden="true" />
          ) : (
            <ChevronDown aria-hidden="true" />
          )}
        </button>
      )}
      {d.isAdmin && !d.queryMode && d.onAddRelative && (
        <div className="fnode-anchors">
          {anchorPositions.map(({ role, pos }) => (
            <button
              key={role}
              type="button"
              className={`fnode-plus fnode-plus-${pos}`}
              aria-label={`${t("add_" + role)} (${d.name})`}
              title={t("add_" + role)}
              onClick={(e) => {
                e.stopPropagation();
                d.onAddRelative?.(d.personId, role);
              }}
            >
              <Plus aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
