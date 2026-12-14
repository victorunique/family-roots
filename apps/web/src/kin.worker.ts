import { resolvePair } from "../../../packages/kinship";
import { ends, type Graph } from "../../../packages/domain/graph";
self.onmessage = ({ data }) => {
  if (!data.targets)
    return self.postMessage(
      resolvePair(data.graph, data.from, data.to, data.budget),
    );
  const graph: Graph = data.graph,
    visible = new Set<string>(data.targets);
  const local: Graph = {
    people: graph.people.filter((p) => visible.has(p.id)),
    relations: graph.relations.filter((r) =>
      ends(r).every((id) => visible.has(id)),
    ),
    overrides: graph.overrides,
  };
  const labels: Record<string, string> = {};
  for (const id of visible) {
    if (id === data.from) continue;
    const answer = resolvePair(local, data.from, id, 2500).forward;
    const candidate = answer.candidates[0];
    if (
      !candidate ||
      answer.certainty !== "confirmed" ||
      answer.candidates.length !== 1
    )
      continue;
    labels[id] =
      (candidate.address?.zh || candidate.everyday) +
      " · " +
      (candidate.address?.en || candidate.everydayEn);
  }
  self.postMessage(labels);
};
