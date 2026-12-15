import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  type ReactFlowInstance,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { type Graph, ends } from "../../../packages/domain/graph";
import type { Person } from "../../../packages/domain";
import { familyLayout, neighbourhood, occurrences } from "./graph";
import { age, localDay } from "../../../packages/domain/date";
import { Portrait } from "./Timeline";
import { Export } from "./Export";
import type { Session } from "../../../packages/domain";
export default function Tree({
  f,
  s,
  graph,
  focus,
  centre,
  label,
  select,
  mode,
  actions,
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
  actions?: (person: Person) => ReactNode;
  lastRelation?: string | undefined;
}) {
  const { t } = useTranslation();
  const [flow, ready] = useState<ReactFlowInstance>();
  const centred = mode === "centred";
  const [folded, fold] = useState(new Set<string>());
  const [depth, setDepth] = useState(centred ? 1 : 2),
    [detailed, show] = useState(false),
    [selected, choose] = useState(focus);
  const [positions, place] = useState<
    { id: string; x: number; y: number }[] | null
  >();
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
    // The chosen node can be exactly on the outermost displayed generation.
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
  const edges: Edge[] = useMemo(
    () =>
      graph.relations
        .filter((r) => ends(r).every((id) => visible.has(id)))
        .map((r) => {
          const [source, target] = ends(r);
          const past = r.type !== "sibling" && r.status !== "current";
          return {
            source,
            target,
            id: r.id,
            type: "smoothstep",
            label:
              t(r.kind === "step" ? "stepParent" : r.kind) +
              (past ? " · " + t(r.status) : ""),
            style: {
              stroke:
                "var(--edge-" +
                (past
                  ? "historical"
                  : r.kind === "biological"
                    ? "biological"
                    : "social") +
                ")",
              strokeWidth: 2,
              strokeDasharray: past
                ? "6 6"
                : r.kind === "biological"
                  ? ""
                  : "10 4 2 4",
            },
          };
        }),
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
        "elk.layered.spacing.nodeNodeBetweenLayers": "88",
      },
      children: [...visible].map((id) => ({
        id,
        width: detailed ? 220 : 164,
        height: detailed ? 112 : 76,
      })),
      edges: edges.map((e) => ({
        id: e.id,
        sources: [e.source],
        targets: [e.target],
      })),
    });
    return () => worker.terminate();
  }, [visible, edges, detailed, focus, graph, centred]);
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
      const year =
        p.birthDate?.kind === "exact"
          ? p.birthDate.date.slice(0, 4)
          : p.birthDate && "year" in p.birthDate
            ? p.birthDate.year
            : null;
      const years = age(
        p.birthDate,
        p.lifeStatus === "living"
          ? { kind: "exact", date: localDay(f.timezone, new Date()) }
          : p.lifeStatus === "deceased"
            ? p.deathDate
            : undefined,
      );
      return {
        id: n.id,
        position: { x: n.x, y: n.y },
        data: {
          personId: n.personId,
          label: (
            <>
              {detailed && <Portrait p={p} label={label(p)} s={s} />}
              <b title={label(p)}>{label(p)}</b>
              {n.id !== n.personId && <small>↗ {t("samePerson")}</small>}
              {labels[p.id] && <small>{labels[p.id]}</small>}
              {detailed && year && (
                <small>
                  {year}
                  {years ? " · " + t("age") + " " + years : ""}
                </small>
              )}
              {n.id === focus && <small>◎ {t("centre")}</small>}
              {detailed && p.gender && <small>{t(p.gender)}</small>}
            </>
          ),
        },
        style: {
          width: detailed ? 220 : 164,
          minHeight: detailed ? 112 : 76,
          background: "var(--surface)",
          color: "var(--text)",
          fontSize: 16,
          borderRadius: 14,
          border:
            n.personId === selected && selected !== focus
              ? "3px solid var(--selected)"
              : n.id === focus
                ? "3px solid var(--primary)"
                : "1px solid var(--border)",
        },
      };
    });
  return (
    <>
      {person && actions?.(person)}
      <div className="actions tree-controls">
        <button
          aria-label={t("lessDepth")}
          disabled={depth <= 1}
          onClick={() => setDepth(depth - 1)}
        >
          −
        </button>
        {t("depth")} {depth}
        <button aria-label={t("moreDepth")} onClick={() => setDepth(depth + 1)}>
          +
        </button>
        <button onClick={() => show(!detailed)}>
          {t(detailed ? "compact" : "detailed")}
        </button>
      </div>
      <p className="tree-legend">
        <small>
          ━━ {t("biological")}　━·━ {t("socialEdge")}　┄┄ {t("historical")}
        </small>
      </p>
      {ids.length > 150 && <p>{t("limit")}</p>}
      <div className="canvas">
        {positions ? (
          <ReactFlow
            nodes={nodes}
            edges={links}
            onInit={ready}
            fitView
            nodesDraggable={false}
            nodesConnectable={false}
            onNodesChange={(changes) => {
              for (const change of changes) {
                if (change.type !== "select" || !change.selected) continue;
                const card = cards.find((c) => c.id === change.id);
                if (card) choose(card.personId);
              }
            }}
            onNodeClick={(_, node) => {
              const id = String(node.data.personId);
              choose(id);
              if (id !== node.id)
                void flow?.fitView({ nodes: [{ id }], maxZoom: 1 });
            }}
            minZoom={0.05}
            preventScrolling={false}
          >
            <Controls showInteractive={false} />
            <Background />
          </ReactFlow>
        ) : (
          <p>{t(positions === null ? "UNAVAILABLE" : "loading")}</p>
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
              label: String(e.label),
            }))}
          />
        )}
      {person && (
        <div className="row tree-links">
          <Link to={"/people/" + person.id}>{label(person)}</Link>
          <button
            onClick={() => {
              const next = new Set(folded);
              if (next.has(person.id)) next.delete(person.id);
              else next.add(person.id);
              fold(next);
            }}
          >
            {t(folded.has(person.id) ? "unfold" : "fold")}
          </button>
          <button onClick={() => centre(person.id)}>{t("focus")}</button>
          <button onClick={() => select(focus, person.id)}>
            {t("viewRelationship")}
          </button>
        </div>
      )}
    </>
  );
}
