import { test, expect } from "vitest";
import { fixture } from "../../fixtures/family";
import ELK from "elkjs/lib/elk.bundled.js";
test("1000 people, 25 generations and bounded layered layout", async () => {
  const { people, edges } = fixture();
  expect(people.length).toBe(1000);
  expect(edges.length).toBeGreaterThanOrEqual(1500);
  expect(edges.every((e) => e.childId > e.parentId)).toBe(true);
  const start = performance.now();
  const layout = await new ELK().layout({
    id: "tree",
    layoutOptions: { "elk.algorithm": "layered", "elk.direction": "DOWN" },
    children: people
      .slice(0, 150)
      .map(({ id }) => ({ id, width: 164, height: 76 })),
    edges: edges
      .filter((e) => e.childId <= people[149]!.id)
      .map((e) => ({ id: e.id, sources: [e.parentId], targets: [e.childId] })),
  });
  expect(layout.children?.length).toBe(150);
  console.log("Local layout ms", performance.now() - start);
});
import { search } from "../../packages/domain/graph";
import { resolvePair } from "../../packages/kinship";
test("local warm 1000-person search and two-way query p95", () => {
  const { people, edges } = fixture();
  const graph = {
    people,
    relations: edges.map((e) => ({
      ...e,
      type: "parent" as const,
      version: 1,
      status: "current" as const,
      certainty: "confirmed" as const,
      visibility: "family" as const,
    })),
    overrides: [],
  };
  const measure = (run: (i: number) => void) => {
    const times = Array.from({ length: 20 }, (_, i) => {
      const start = performance.now();
      run(i);
      return performance.now() - start;
    });
    return times.sort((a, b) => a - b)[18]!;
  };
  const lookup = measure((i) =>
    expect(search(people, "Rowan " + (400 + i))[0]?.givenNames).toBe(
      "Rowan " + (400 + i),
    ),
  );
  const kin = measure((i) =>
    expect(
      resolvePair(graph, people[801 + i]!.id, people[761 + i]!.id).forward
        .candidates.length,
    ).toBeGreaterThan(0),
  );
  console.log("p95 ms", { lookup, kin });
  expect(lookup).toBeLessThan(300);
  expect(kin).toBeLessThan(500);
}, 30000);
