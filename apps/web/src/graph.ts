import { api, Failure } from "./api";
import type { Session, Meta } from "../../../packages/domain";
import { ends, type Graph } from "../../../packages/domain/graph";
export async function loadGraph(
  session: Session,
  preview?: (people: Graph["people"]) => void,
) {
  let revision = "";
  async function section<T>(name: string) {
    let cursor = "";
    const items: T[] = [];
    do {
      const meta: Meta = { requestId: "" };
      const rows = await api<T[]>(
        "graph?section=" +
          name +
          "&cursor=" +
          cursor +
          (revision ? "&revision=" + revision : ""),
        session,
        undefined,
        "GET",
        undefined,
        undefined,
        meta,
      );
      if (revision && meta.graphRevision !== revision)
        throw new Failure("SNAPSHOT_CHANGED");
      revision = meta.graphRevision ?? "";
      cursor = meta.nextCursor ?? "";
      if (name === "people" && !items.length && rows.length)
        preview?.(rows.slice(0, 12) as Graph["people"]);
      items.push(...rows);
    } while (cursor);
    return items;
  }
  const graph: Graph = {
    people: await section("people"),
    relations: [],
    overrides: [],
  };
  if (graph.people.length > 1) {
    for (const type of ["parent", "partner", "sibling"])
      graph.relations.push(
        ...(await section<Graph["relations"][number]>(type)),
      );
    graph.overrides = await section("overrides");
  }
  return { ...graph, revision };
}
export function branch(graph: Graph, id: string, depth = Infinity) {
  const found = new Set([id]),
    adj = new Map<string, string[]>();
  for (const e of graph.relations) {
    const [x, y] = ends(e);
    for (const [a, b] of [
      [x, y],
      [y, x],
    ] as const) {
      if (!adj.has(a)) adj.set(a, []);
      adj.get(a)!.push(b);
    }
  }
  const queue: [string, number][] = [[id, 0]];
  for (const [node, n] of queue)
    if (n < depth)
      for (const to of adj.get(node) ?? [])
        if (!found.has(to)) {
          queue.push([to, n + 1]);
          found.add(to);
        }
  return found;
}
export function familyLayout(
  graph: Graph,
  focus: string,
  positions: { id: string; x: number; y: number }[],
  centred: boolean,
  detailed: boolean,
) {
  const cardWidth = detailed ? 260 : 204,
    spacing = detailed ? 258 : 174;
  const ids = new Set(positions.map((n) => n.id));
  const adjacency = new Map<string, { id: string; delta: number }[]>();
  for (const edge of graph.relations) {
    const [x, y] = ends(edge);
    if (!ids.has(x) || !ids.has(y)) continue;
    const delta = edge.type === "parent" ? 1 : 0;
    for (const [a, b, n] of [
      [x, y, delta],
      [y, x, -delta],
    ] as const) {
      if (!adjacency.has(a)) adjacency.set(a, []);
      adjacency.get(a)!.push({ id: b, delta: n });
    }
  }
  const ranks = new Map([[focus, 0]]);
  for (const [key, level] of ranks)
    for (const edge of adjacency.get(key) ?? [])
      if (!ranks.has(edge.id)) ranks.set(edge.id, level + edge.delta);
  const rows = new Map<number, typeof positions>();
  for (const pos of positions) {
    const rank = ranks.get(pos.id) ?? 0;
    if (!rows.has(rank)) rows.set(rank, []);
    rows.get(rank)!.push(pos);
  }
  const width = Math.max(...Array.from(rows.values(), (row) => row.length));
  const first = Math.min(...rows.keys());
  return Array.from(rows.entries()).flatMap(([level, row]) => {
    row.sort((a, b) => a.x - b.x);
    if (centred && level === 0) {
      const index = row.findIndex((n) => n.id === focus);
      if (index !== -1)
        row.splice(Math.floor(row.length / 2), 0, ...row.splice(index, 1));
    }
    return row.map((n, i) => ({
      id: n.id,
      x: 16 + cardWidth * ((width - row.length) / 2 + i),
      y: 16 + spacing * (level - first),
    }));
  });
}
export function neighbourhood(
  graph: Graph,
  id: string,
  depth: number,
  centred: boolean,
  folded: Set<string>,
) {
  const edges = graph.relations;
  const parents = new Set(
    edges.flatMap((r) =>
      r.type === "parent" && r.childId === id ? [r.parentId] : [],
    ),
  );
  const links = new Map<string, Set<string>>();
  function link(a: string, b: string) {
    if (!links.has(a)) links.set(a, new Set());
    links.get(a)!.add(b);
  }
  for (const e of edges) {
    const [x, y] = ends(e);
    link(x, y);
    link(y, x);
    if (centred && e.type === "parent" && parents.has(x) && !folded.has(x))
      link(id, y);
  }
  const result = new Map([[id, 0]]);
  for (const [key, n] of result)
    if (n < depth && !folded.has(key))
      for (const next of links.get(key) ?? [])
        if (!result.has(next)) result.set(next, n + 1);
  return Array.from(result.keys());
}
