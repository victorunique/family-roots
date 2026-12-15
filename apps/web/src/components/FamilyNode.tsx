import { useRef } from "react";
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

const ports: readonly {
  id: "top" | "right" | "bottom" | "left";
  role: RelativeRole;
  position: Position;
}[] = [
  { id: "top", role: "parent", position: Position.Top },
  { id: "right", role: "partner", position: Position.Right },
  { id: "bottom", role: "child", position: Position.Bottom },
  { id: "left", role: "sibling", position: Position.Left },
];

export function FamilyNode({ data }: NodeProps) {
  const { t } = useTranslation();
  const d = data as unknown as FamilyNodeData;
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const canEdit = d.isAdmin && !d.queryMode;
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
      {ports.map(({ id, role, position }) => (
        <Handle
          key={id}
          id={id}
          type="source"
          position={position}
          isConnectable={canEdit}
          role={canEdit ? "button" : undefined}
          tabIndex={canEdit ? 0 : undefined}
          className={canEdit ? `fnode-port fnode-port-${id}` : "fnode-handle"}
          aria-label={canEdit ? `${t("add_" + role)} (${d.name})` : undefined}
          title={canEdit ? `${t("add_" + role)} · ${t("dragHint")}` : undefined}
          onPointerDown={(e) => {
            downAt.current = { x: e.clientX, y: e.clientY };
          }}
          onKeyDown={(e) => {
            if (!canEdit || !d.onAddRelative) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              d.onAddRelative(d.personId, role);
            }
          }}
          onClick={(e) => {
            if (!canEdit || !d.onAddRelative) return;
            e.stopPropagation();
            const start = downAt.current;
            downAt.current = null;
            if (
              start &&
              Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5
            ) {
              return;
            }
            d.onAddRelative(d.personId, role);
          }}
        >
          {canEdit && <Plus aria-hidden="true" />}
        </Handle>
      ))}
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
          className="fnode-fold nodrag nopan"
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
    </div>
  );
}
