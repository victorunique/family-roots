import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  ConnectionMode,
  type Connection,
  type Node,
  type ReactFlowInstance,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTranslation } from "react-i18next";
import {
  Crosshair,
  Info,
  LayoutGrid,
  Maximize2,
  Minus,
  Plus,
  SlidersHorizontal,
  Waypoints,
} from "lucide-react";
import {
  type Graph,
  type Relation,
  ends,
} from "../../../packages/domain/graph";
import type { Person, Session } from "../../../packages/domain";
import { familyLayout, neighbourhood, occurrences } from "./graph";
import { age, localDay } from "../../../packages/domain/date";
import { Export } from "./Export";
import { FamilyNode, type FamilyNodeData } from "./components/FamilyNode";
import { FamilyEdge, type FamilyEdgeData } from "./components/FamilyEdge";
import { TreeInspector } from "./components/TreeInspector";
import {
  chooseHandles,
  clearSavedPositions,
  inferRoleFromHandles,
  loadSavedPositions,
  savePositions,
  type Point,
  type PositionMap,
} from "./components/treeCanvas";
import type { RelativeRole } from "./RelativeFields";

const nodeTypes = { family: FamilyNode };
const edgeTypes = { family: FamilyEdge };

function formatBirthAge(
  p: Person,
  timezone: string,
  ageLabel: string,
): string | undefined {
  const year =
    p.birthDate?.kind === "exact"
      ? p.birthDate.date.slice(0, 4)
      : p.birthDate && "year" in p.birthDate
        ? String(p.birthDate.year)
        : null;
  if (!year) return undefined;
  const years = age(
    p.birthDate,
    p.lifeStatus === "living"
      ? { kind: "exact", date: localDay(timezone, new Date()) }
      : p.lifeStatus === "deceased"
        ? p.deathDate
        : undefined,
  );
  return years ? `${year} · ${ageLabel} ${years}` : year;
}

function buildEdges(
  graph: Graph,
  visible: Set<string>,
  t: (k: string) => string,
  posById: Map<string, Point>,
  selectedEdgeId: string,
  isAdmin: boolean,
  onEditRelation?: (relation: Relation) => void,
  onDeleteRelation?: (relation: Relation) => void,
): Edge[] {
  return graph.relations
    .filter((r) => ends(r).every((id) => visible.has(id)))
    .map((r) => {
      const [source, target] = ends(r);
      const past = r.type !== "sibling" && r.status !== "current";
      const alwaysShowLabel = past || r.kind !== "biological";
      const colorVar = past
        ? "historical"
        : r.kind === "biological"
          ? "biological"
          : "social";
      const text =
        t(r.kind === "step" ? "stepParent" : r.kind) +
        (past ? " · " + t(r.status) : "");
      const handles = chooseHandles(
        r.type,
        posById.get(source),
        posById.get(target),
      );
      const data: FamilyEdgeData = {
        relation: r,
        text,
        alwaysShowLabel,
        isSelected: r.id === selectedEdgeId,
        isAdmin,
        onEdit: onEditRelation,
        onDelete: onDeleteRelation,
      };
      return {
        source,
        target,
        id: r.id,
        type: "family",
        sourceHandle: handles.sourceHandle,
        targetHandle: handles.targetHandle,
        label: text,
        data,
        style: {
          stroke: `var(--edge-${colorVar})`,
          strokeWidth: 2,
          strokeDasharray: past
            ? "6 6"
            : r.kind === "biological"
              ? ""
              : "10 4 2 4",
        },
      };
    });
}

export default function Tree({
  f,
  s,
  graph,
  focus,
  centre,
  label,
  select,
  mode: _mode,
  onAddRelative,
  onConnectPeople,
  onEditRelation,
  onDeleteRelation,
  headerSlot,
  lastRelation,
}: {
  f: { timezone: string };
  graph: Graph;
  s: Session;
  focus: string;
  centre: (id: string) => void;
  label: (p: Person) => string;
  select: (a: string, b: string) => void;
  mode?: string;
  onAddRelative?: ((person: Person, role: RelativeRole) => void) | undefined;
  onConnectPeople?:
    ((source: Person, target: Person, role: RelativeRole) => void) | undefined;
  onEditRelation?: ((relation: Relation) => void) | undefined;
  onDeleteRelation?: ((relation: Relation) => void) | undefined;
  headerSlot?: ReactNode;
  lastRelation?: string | undefined;
}) {
  const { t } = useTranslation();
  const [flow, ready] = useState<ReactFlowInstance>();
  const centred = true;
  const [folded, fold] = useState(new Set<string>());
  const [depth, setDepth] = useState(2);
  const [detailed, show] = useState(false);
  const [selected, choose] = useState(focus);
  const [selectedEdgeId, setSelectedEdgeId] = useState("");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [queryMode, setQueryMode] = useState(false);
  const [ab, setAb] = useState<[string, string]>(["", ""]);
  const [customPositions, setCustomPositions] =
    useState<PositionMap>(loadSavedPositions);
  const [measured, setMeasured] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [positions, place] = useState<
    { id: string; x: number; y: number }[] | null
  >();

  const isAdmin = !!onAddRelative;
  const people = useMemo(
    () => new Map(graph.people.map((p) => [p.id, p])),
    [graph],
  );
  const ids = useMemo(
    () => neighbourhood(graph, focus, depth, centred, folded),
    [graph, focus, depth, centred, folded],
  );

  const revealed = useRef<string | undefined>(undefined);
  const recent = graph.relations.find((r) => r.id === lastRelation);
  useEffect(() => {
    if (!recent || recent.id === revealed.current) return;
    revealed.current = recent.id;
    const pair = ends(recent);
    fold((current) => {
      if (!pair.some((id) => current.has(id))) return current;
      const next = new Set(current);
      for (const id of pair) next.delete(id);
      return next;
    });
    setDepth((current) => {
      const shown = neighbourhood(graph, focus, current, centred, new Set());
      return pair.every((id) => shown.includes(id)) ? current : current + 1;
    });
  }, [recent, graph, focus, centred]);

  const visible = useMemo(() => {
    const priority = recent
      ? ends(recent).filter((id) => ids.includes(id))
      : [];
    return new Set([...new Set([focus, ...priority, ...ids])].slice(0, 150));
  }, [ids, recent, focus]);

  const [labels, annotate] = useState<Record<string, string>>({});
  useEffect(() => {
    annotate({});
    const worker = new Worker(new URL("./kin.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e) => annotate(e.data);
    worker.postMessage({ graph, from: focus, targets: [...visible] });
    return () => worker.terminate();
  }, [graph, focus, visible]);

  const layoutEdges = useMemo(
    () =>
      graph.relations
        .filter((r) => ends(r).every((id) => visible.has(id)))
        .map((r) => {
          const [source, target] = ends(r);
          return { id: r.id, sources: [source], targets: [target] };
        }),
    [graph, visible],
  );

  useEffect(() => {
    if (!visible.has(selected)) choose(focus);
  }, [visible, selected, focus]);

  useEffect(() => {
    const worker = new Worker(new URL("./layout.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e) =>
      place(
        e.data ? familyLayout(graph, focus, e.data, centred, detailed) : null,
      );
    worker.onerror = () => place(null);
    worker.postMessage({
      id: "tree",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": "DOWN",
        "elk.layered.spacing.nodeNodeBetweenLayers": "96",
        "elk.spacing.nodeNode": "84",
      },
      children: [...visible].map((id) => ({
        id,
        width: detailed ? 248 : 204,
        height: detailed ? 116 : 84,
      })),
      edges: layoutEdges,
    });
    return () => worker.terminate();
  }, [visible, layoutEdges, detailed, focus, graph, centred]);

  function toggleFold(id: string) {
    fold((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleNodeSelect(personId: string, nodeId?: string) {
    setSelectedEdgeId("");
    if (queryMode) {
      setAb(([a, b]) =>
        !a ? [personId, ""] : !b ? [a, personId] : [personId, ""],
      );
      return;
    }
    choose(personId);
    setInspectorOpen(true);
    if (nodeId && personId !== nodeId) {
      void flow?.fitView({ nodes: [{ id: personId }], maxZoom: 1 });
    }
  }

  function handleConnect(connection: Connection) {
    if (!onConnectPeople || !connection.source || !connection.target) return;
    const sourceCard = cards.find((c) => c.id === connection.source);
    const targetCard = cards.find((c) => c.id === connection.target);
    const sourcePerson = sourceCard
      ? people.get(sourceCard.personId)
      : undefined;
    const targetPerson = targetCard
      ? people.get(targetCard.personId)
      : undefined;
    if (!sourcePerson || !targetPerson || sourcePerson.id === targetPerson.id) {
      return;
    }
    const role = inferRoleFromHandles(
      connection.sourceHandle,
      connection.targetHandle,
    );
    onConnectPeople(sourcePerson, targetPerson, role);
  }

  const person = people.get(selected) ?? people.get(focus);
  const { nodes: baseCards, links: baseLinks } = useMemo(
    () =>
      occurrences(
        graph,
        positions ?? [],
        graph.relations
          .filter((r) => ends(r).every((id) => visible.has(id)))
          .map((r) => {
            const [source, target] = ends(r);
            return { id: r.id, source, target };
          }),
        detailed,
      ),
    [graph, positions, visible, detailed],
  );

  const cards = useMemo(
    () =>
      baseCards.map((n) => {
        const custom = customPositions[n.id];
        return custom ? { ...n, x: custom.x, y: custom.y } : n;
      }),
    [baseCards, customPositions],
  );

  const posById = useMemo(
    () => new Map(cards.map((n) => [n.id, { x: n.x, y: n.y }])),
    [cards],
  );

  const links = useMemo(() => {
    const targetById = new Map(baseLinks.map((e) => [e.id, e.target]));
    return buildEdges(
      graph,
      visible,
      t,
      posById,
      selectedEdgeId,
      isAdmin,
      onEditRelation,
      onDeleteRelation,
    ).map((edge) => {
      const target = targetById.get(edge.id) ?? edge.target;
      const rel = (edge.data as unknown as FamilyEdgeData).relation;
      const handles = chooseHandles(
        rel.type,
        posById.get(edge.source),
        posById.get(target),
      );
      return {
        ...edge,
        target,
        sourceHandle: handles.sourceHandle,
        targetHandle: handles.targetHandle,
      };
    });
  }, [
    baseLinks,
    graph,
    visible,
    t,
    posById,
    selectedEdgeId,
    isAdmin,
    onEditRelation,
    onDeleteRelation,
  ]);

  const nodes: Node[] = cards
    .filter((n) => people.has(n.personId))
    .map((n) => {
      const p = people.get(n.personId)!;
      const custom = customPositions[n.id];
      const data: FamilyNodeData = {
        personId: n.personId,
        person: p,
        name: label(p),
        session: s,
        kinship: labels[p.id],
        yearText: formatBirthAge(p, f.timezone, t("age")),
        genderText: p.gender ? t(p.gender) : undefined,
        isFocus: n.id === focus,
        isSelected: n.personId === selected,
        isDuplicate: n.id !== n.personId,
        detailed,
        isAdmin,
        isFolded: folded.has(n.personId),
        abSlot:
          queryMode && ab[0] === n.personId
            ? "A"
            : queryMode && ab[1] === n.personId
              ? "B"
              : undefined,
        queryMode,
        onAddRelative: onAddRelative
          ? (pid, role) => {
              const target = people.get(pid);
              if (target) onAddRelative(target, role);
            }
          : undefined,
        onToggleFold: toggleFold,
      };
      const m = measured[n.id];
      return {
        id: n.id,
        type: "family",
        position: custom ? { x: custom.x, y: custom.y } : { x: n.x, y: n.y },
        ...(m ? { measured: m } : {}),
        initialWidth: detailed ? 248 : 204,
        initialHeight: detailed ? 116 : 84,
        data,
      };
    });

  const personA = ab[0] ? people.get(ab[0]) : undefined;
  const personB = ab[1] ? people.get(ab[1]) : undefined;

  return (
    <div className="tree-stage">
      <div className="tree-hud-top">
        <div className="tree-hud-group">{headerSlot}</div>
        <div className="tree-hud-group tree-hud-right">
          <button
            type="button"
            className="hud-pill"
            aria-pressed={queryMode}
            onClick={() => {
              setQueryMode((v) => !v);
              setAb(["", ""]);
              setSettingsOpen(false);
              setLegendOpen(false);
              setSelectedEdgeId("");
            }}
          >
            <Waypoints aria-hidden="true" />
            <span>{t("queryTwo")}</span>
          </button>
          <div className="hud-anchor">
            <button
              type="button"
              className="hud-pill"
              aria-expanded={settingsOpen}
              onClick={() => {
                setSettingsOpen((v) => !v);
                setLegendOpen(false);
              }}
            >
              <SlidersHorizontal aria-hidden="true" />
              <span>{t("treeSettings")}</span>
            </button>
            {settingsOpen && (
              <div className="hud-popover">
                <div className="hud-popover-row">
                  <span>
                    {t("depth")}: <b>{depth}</b>
                  </span>
                  <div className="hud-stepper">
                    <button
                      type="button"
                      aria-label={t("lessDepth")}
                      disabled={depth <= 1}
                      onClick={() => setDepth(depth - 1)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label={t("moreDepth")}
                      onClick={() => setDepth(depth + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="hud-popover-row">
                  <button
                    type="button"
                    aria-pressed={!detailed}
                    onClick={() => show(false)}
                  >
                    {t("compact")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={detailed}
                    onClick={() => show(true)}
                  >
                    {t("detailed")}
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="hud-anchor">
            <button
              type="button"
              className="hud-pill"
              aria-expanded={legendOpen}
              onClick={() => {
                setLegendOpen((v) => !v);
                setSettingsOpen(false);
              }}
            >
              <Info aria-hidden="true" />
              <span>{t("legend")}</span>
            </button>
            {legendOpen && (
              <div className="hud-popover legend-popover">
                <div>
                  <span className="legend-line bio" /> {t("biological")}
                </div>
                <div>
                  <span className="legend-line social" /> {t("socialEdge")}
                </div>
                <div>
                  <span className="legend-line hist" /> {t("historical")}
                </div>
              </div>
            )}
          </div>
          {positions &&
            positions.every((n) => visible.has(n.id)) &&
            positions.length === visible.size && (
              <Export
                s={s}
                revision={graph.revision ?? ""}
                nodes={cards.map((n) => ({
                  ...n,
                  name:
                    label(people.get(n.personId)!) +
                    (n.id === n.personId ? "" : " ↗ " + t("samePerson")),
                }))}
                edges={links.map((e) => ({
                  source: e.source,
                  target: e.target,
                  label: String(e.label ?? t("biological")),
                }))}
              />
            )}
        </div>
      </div>

      {ids.length > 150 && <p className="tree-limit-banner">{t("limit")}</p>}

      <div className="canvas-full">
        {positions ? (
          <ReactFlow
            nodes={nodes}
            edges={links}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            connectionMode={ConnectionMode.Loose}
            onInit={ready}
            fitView
            fitViewOptions={{ padding: 0.28, maxZoom: 1 }}
            nodesDraggable
            nodesConnectable={isAdmin && !queryMode}
            onConnect={handleConnect}
            onPaneClick={() => {
              setSettingsOpen(false);
              setLegendOpen(false);
              setSelectedEdgeId("");
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdgeId((prev) => (prev === edge.id ? "" : edge.id));
              setInspectorOpen(false);
            }}
            onNodesChange={(changes) => {
              let nextPositions: PositionMap | null = null;
              let nextMeasured: Record<
                string,
                { width: number; height: number }
              > | null = null;
              let shouldPersist = false;
              for (const change of changes) {
                if (
                  change.type === "dimensions" &&
                  change.dimensions &&
                  change.dimensions.width > 0 &&
                  change.dimensions.height > 0
                ) {
                  const prev = measured[change.id];
                  if (
                    !prev ||
                    prev.width !== change.dimensions.width ||
                    prev.height !== change.dimensions.height
                  ) {
                    nextMeasured = nextMeasured ?? { ...measured };
                    nextMeasured[change.id] = {
                      width: change.dimensions.width,
                      height: change.dimensions.height,
                    };
                  }
                } else if (change.type === "position" && change.position) {
                  nextPositions = nextPositions ?? { ...customPositions };
                  nextPositions[change.id] = {
                    x: Math.round(change.position.x),
                    y: Math.round(change.position.y),
                  };
                  if (change.dragging === false) shouldPersist = true;
                } else if (change.type === "select" && change.selected) {
                  const card = cards.find((c) => c.id === change.id);
                  if (card) handleNodeSelect(card.personId);
                }
              }
              if (nextMeasured) setMeasured(nextMeasured);
              if (nextPositions) {
                setCustomPositions(nextPositions);
                if (shouldPersist) savePositions(nextPositions);
              }
            }}
            onNodeClick={(_, node) => {
              handleNodeSelect(String(node.data.personId), node.id);
            }}
            minZoom={0.08}
            maxZoom={2}
            preventScrolling={false}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={24}
              size={1.2}
              color="var(--canvas-dot)"
            />
          </ReactFlow>
        ) : (
          <p className="canvas-status">
            {t(positions === null ? "UNAVAILABLE" : "loading")}
          </p>
        )}
      </div>

      <div className="tree-hud tree-hud-bl">
        <button
          type="button"
          className="hud-icon-btn"
          aria-label={t("zoomOut")}
          onClick={() => void flow?.zoomOut()}
        >
          <Minus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="hud-icon-btn"
          aria-label={t("zoomIn")}
          onClick={() => void flow?.zoomIn()}
        >
          <Plus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="hud-icon-btn"
          aria-label={t("fit")}
          title={t("fit")}
          onClick={() => void flow?.fitView({ padding: 0.28, maxZoom: 1 })}
        >
          <Maximize2 aria-hidden="true" />
        </button>
        <button
          type="button"
          className="hud-icon-btn"
          aria-label={t("locateFocus")}
          title={t("locateFocus")}
          onClick={() =>
            void flow?.fitView({ nodes: [{ id: focus }], maxZoom: 1 })
          }
        >
          <Crosshair aria-hidden="true" />
        </button>
        <button
          type="button"
          className="hud-icon-btn"
          aria-label={t("autoLayout")}
          title={t("autoLayout")}
          onClick={() => {
            setCustomPositions((prev) =>
              clearSavedPositions(
                prev,
                cards.map((c) => c.id),
              ),
            );
            requestAnimationFrame(
              () =>
                void flow?.fitView({
                  padding: 0.28,
                  maxZoom: 1,
                  duration: 240,
                }),
            );
          }}
        >
          <LayoutGrid aria-hidden="true" />
        </button>
      </div>

      {queryMode && (
        <div className="tree-ab-bar" role="status">
          <span className="ab-slot">
            <b>A</b> {personA ? label(personA) : t("pickA")}
          </span>
          <span className="ab-arrow" aria-hidden="true">
            ↔
          </span>
          <span className="ab-slot">
            <b>B</b> {personB ? label(personB) : t("pickB")}
          </span>
          <button
            type="button"
            className="primary"
            disabled={!ab[0] || !ab[1]}
            onClick={() => select(ab[0], ab[1])}
          >
            {t("viewRelationship")}
          </button>
          <button
            type="button"
            onClick={() => {
              setQueryMode(false);
              setAb(["", ""]);
            }}
          >
            {t("cancel")}
          </button>
        </div>
      )}

      {!queryMode && inspectorOpen && person && (
        <TreeInspector
          person={person}
          name={label(person)}
          session={s}
          kinship={labels[person.id]}
          isFocus={person.id === focus}
          isFolded={folded.has(person.id)}
          isAdmin={isAdmin}
          onClose={() => setInspectorOpen(false)}
          onFocus={() => centre(person.id)}
          onToggleFold={() => toggleFold(person.id)}
          onViewRelationship={() => select(focus, person.id)}
          onAddRelative={
            onAddRelative ? (role) => onAddRelative(person, role) : undefined
          }
        />
      )}
    </div>
  );
}
