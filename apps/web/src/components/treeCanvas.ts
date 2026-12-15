import type { RelativeRole } from "../RelativeFields";

export type Point = { x: number; y: number };
export type PositionMap = Record<string, Point>;

const STORAGE_KEY = "fr.tree.layout.v1";

export function inferRoleFromHandles(
  sourceHandle?: string | null,
  targetHandle?: string | null,
): RelativeRole {
  if (sourceHandle === "bottom" || targetHandle === "top") return "child";
  if (sourceHandle === "top" || targetHandle === "bottom") return "parent";
  return "partner";
}

export function chooseHandles(
  relationType: "parent" | "partner" | "sibling",
  sourcePos?: Point,
  targetPos?: Point,
): { sourceHandle: string; targetHandle: string } {
  if (relationType === "parent") {
    return { sourceHandle: "bottom", targetHandle: "top" };
  }
  const leftToRight = !sourcePos || !targetPos || sourcePos.x <= targetPos.x;
  return leftToRight
    ? { sourceHandle: "right", targetHandle: "left" }
    : { sourceHandle: "left", targetHandle: "right" };
}

export function loadSavedPositions(): PositionMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const clean: PositionMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v === "object" &&
        typeof (v as Point).x === "number" &&
        typeof (v as Point).y === "number" &&
        Number.isFinite((v as Point).x) &&
        Number.isFinite((v as Point).y)
      ) {
        clean[k] = { x: (v as Point).x, y: (v as Point).y };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function savePositions(map: PositionMap): void {
  try {
    if (!Object.keys(map).length) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function clearSavedPositions(
  current: PositionMap,
  idsToClear: Iterable<string>,
): PositionMap {
  const next = { ...current };
  for (const id of idsToClear) delete next[id];
  savePositions(next);
  return next;
}
