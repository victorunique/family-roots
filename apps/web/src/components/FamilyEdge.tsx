import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from "@xyflow/react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Relation } from "../../../../packages/domain/graph";

export type FamilyEdgeData = {
  relation: Relation;
  text: string;
  alwaysShowLabel: boolean;
  isSelected: boolean;
  isAdmin: boolean;
  onEdit?: ((relation: Relation) => void) | undefined;
  onDelete?: ((relation: Relation) => void) | undefined;
};

export function FamilyEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  data,
}: EdgeProps) {
  const { t } = useTranslation();
  const d = data as unknown as FamilyEdgeData | undefined;
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 14,
  });

  const showPill = !!d && (d.isSelected || d.alwaysShowLabel);

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={24}
        style={{
          ...style,
          strokeWidth: d?.isSelected ? 3.2 : (style?.strokeWidth ?? 2),
        }}
      />
      {showPill && d && (
        <EdgeLabelRenderer>
          <div
            className={
              d.isSelected
                ? "fedge-pill fedge-pill-selected nodrag nopan"
                : "fedge-pill nodrag nopan"
            }
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <span>{d.text}</span>
            {d.isSelected && d.isAdmin && d.onEdit && (
              <button
                type="button"
                className="fedge-btn"
                aria-label={t("editLinkBtn")}
                title={t("editLinkBtn")}
                onClick={(e) => {
                  e.stopPropagation();
                  d.onEdit?.(d.relation);
                }}
              >
                <Pencil aria-hidden="true" />
              </button>
            )}
            {d.isSelected && d.isAdmin && d.onDelete && (
              <button
                type="button"
                className="fedge-btn fedge-btn-danger"
                aria-label={t("unlinkEdge")}
                title={t("unlinkEdge")}
                onClick={(e) => {
                  e.stopPropagation();
                  d.onDelete?.(d.relation);
                }}
              >
                <Trash2 aria-hidden="true" />
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
