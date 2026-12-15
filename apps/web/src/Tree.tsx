import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  type Node,
  type ReactFlowInstance,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTranslation } from "react-i18next";
import {
  Crosshair,
  Info,
  Maximize2,
  Minus,
  Plus,
  SlidersHorizontal,
  Waypoints,
} from "lucide-react";
import { type Graph, ends } from "../../../packages/domain/graph";
import type { Person, Session } from "../../../packages/domain";
import { familyLayout, neighbourhood, occurrences } from "./graph";
import { age, localDay } from "../../../packages/domain/date";
import { Export } from "./Export";
import { FamilyNode, type FamilyNodeData } from "./components/FamilyNode";
import { TreeInspector } from "./components/TreeInspector";
import type { RelativeRole } from "./RelativeFields";

const nodeTypes = { family: FamilyNode };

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
): Edge[] {
  return graph.relations
    .filter((r) => ends(r).every((id) => visible.has(id)))
    .map((r) => {
      const [source, target] = ends(r);
      const past = r.type !== "sibling" && r.status !== "current";
      const showLabel = past || r.kind !== "biological";
      const colorVar = past
        ? "historical"
        : r.kind === "biological"
          ? "biological"
          : "social";
      return {
        source,
        target,
        id: r.id,
        type: "smoothstep",
        label: showLabel
          ? t(r.kind === "step" ? "stepParent" : r.kind) +
            (past ? " · " + t(r.status) : "")
          : undefined,
        style: {
          stroke: `var(--edge-${colorVar})`,
          strokeWidth: 2,
          strokeDasharray: past
            ? "6 6"
            : r.kind === "biological"
              ? ""
              : "10 4 2 4",
        },
        labelStyle: {
          fill: "var(--muted)",
          fontSize: 11,
          fontWeight: 600,
        },
        labelBgStyle: {
          fill: "var(--surface)",
          fillOpacity: 0.92,
        },
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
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
  mode,
  onAddRelative,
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
  mode: string;
  onAddRelative?: ((person: Person, role: RelativeRole) => void) | undefined;
  headerSlot?: ReactNode;
  lastRelation?: string | undefined;
}) {
  const { t } = useTranslation();
  const [flow, ready] = useState<ReactFlowInstance>();
  const centred = mode === "centred";
  const [folded, fold] = useState(new Set<string>());
  const [depth, setDepth] = useState(centred ? 1 : 2);
  const [detailed, show] = useState(false);
  const [selected, choose] = useState(focus);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [queryMode, setQueryMode] = useState(false);
  const [ab, setAb] = useState<[string, string]>(["", ""]);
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

  const edges = useMemo(
    () => buildEdges(graph, visible, t),
    [graph, t, visible],
  );

  useEffect(() => {
    if (!visible.has(selected)) choose(focus);
  }, [visible, selected, focus]);

  useEffect(() => {
    place(undefined);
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
        "elk.spacing.nodeNode": "44",
      },
      children: [...visible].map((id) => ({
        id,
        width: detailed ? 248 : 204,
        height: detailed ? 116 : 84,
      })),
      edges: edges.map((e) => ({
        id: e.id,
        sources: [e.source],
        targets: [e.target],
      })),
    });
    return () => worker.terminate();
  }, [visible, edges, detailed, focus, graph, centred]);

  function toggleFold(id: string) {
    fold((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleNodeSelect(personId: string, nodeId?: string) {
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

  const person = people.get(selected) ?? people.get(focus);
  const { nodes: cards, links } = occurrences(
    graph,
    positions ?? [],
    edges,
    detailed,
  );

  const nodes: Node[] = cards
    .filter((n) => people.has(n.personId))
    .map((n) => {
      const p = people.get(n.personId)!;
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
      return {
        id: n.id,
        type: "family",
        position: { x: n.x, y: n.y },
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
            onInit={ready}
            fitView
            fitViewOptions={{ padding: 0.28, maxZoom: 1 }}
            nodesDraggable={false}
            nodesConnectable={false}
            onPaneClick={() => {
              setSettingsOpen(false);
              setLegendOpen(false);
            }}
            onNodesChange={(changes) => {
              for (const change of changes) {
                if (change.type !== "select" || !change.selected) continue;
                const card = cards.find((c) => c.id === change.id);
                if (card) handleNodeSelect(card.personId);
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
