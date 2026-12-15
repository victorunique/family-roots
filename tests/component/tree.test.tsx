// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import type { ComponentType } from "react";
import { MemoryRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import "../../packages/i18n";
import { queries, reset } from "../../apps/web/src/api";
import Tree from "../../apps/web/src/Tree";
import {
  familyLayout,
  neighbourhood,
  occurrences,
} from "../../apps/web/src/graph";
import type { Graph } from "../../packages/domain/graph";

vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes,
    nodeTypes,
    onNodeClick,
  }: {
    nodes: { id: string; type?: string; data: Record<string, unknown> }[];
    nodeTypes?: Record<
      string,
      ComponentType<{ data: Record<string, unknown> }>
    >;
    onNodeClick: (e: unknown, n: unknown) => void;
  }) => (
    <div>
      {nodes.map((n) => {
        const Custom = n.type && nodeTypes ? nodeTypes[n.type] : undefined;
        return (
          <div
            key={n.id}
            role="button"
            tabIndex={0}
            data-testid={"node" + n.id}
            onClick={(e) => onNodeClick(e, n)}
          >
            {Custom ? <Custom data={n.data} /> : String(n.data.name ?? n.id)}
          </div>
        );
      })}
    </div>
  ),
  Handle: () => null,
  Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
  Background: () => null,
  BackgroundVariant: { Dots: "dots" },
}));

afterEach(() => {
  cleanup();
  reset();
  vi.unstubAllGlobals();
});

const graph: Graph = {
  people: ["A", "B", "C", "D", "E"].map((id) => ({
    id,
    givenNames: id,
    surname: "Smith",
    version: 1,
    gender: "female",
    lifeStatus: "living",
    birthDate: { kind: "year", year: 1990 },
  })),
  relations: ["AB", "AC", "BD"].map((id) => ({
    type: "parent",
    id,
    parentId: id[0]!,
    childId: id[1]!,
    kind: "biological",
    certainty: "confirmed",
    visibility: "family",
    status: "current",
    version: 1,
  })),
  overrides: [],
};

function stubWorker() {
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (e: unknown) => void;
      postMessage(data: { children?: { id: string }[] }) {
        if (!data.children) return;
        queueMicrotask(() =>
          this.onmessage?.({
            data: data.children!.map((n, i) => ({ ...n, x: i, y: i })),
          }),
        );
      }
      terminate() {}
    },
  );
  vi.stubGlobal("fetch", async () => Response.json({ data: [] }));
}

test("inferred siblings, branch collapse and same-generation positions", () => {
  const ids = neighbourhood(graph, "B", 1, true, new Set());
  expect(ids).toEqual(["B", "A", "C", "D"]);
  expect(neighbourhood(graph, "B", 1, false, new Set())).toEqual([
    "B",
    "A",
    "D",
  ]);
  expect(neighbourhood(graph, "B", 2, true, new Set(["A"]))).not.toContain("C");
  const pos = familyLayout(
    graph,
    "B",
    ids.map((id) => ({ id, x: 0, y: 0 })),
    true,
    true,
  );
  const point = (id: string) => pos.find((n) => n.id === id)!;
  expect(point("A").y).toBeLessThan(point("B").y);
  expect(point("B").y).toBe(point("C").y);
  expect(point("B").x).not.toBe(point("C").x);
  expect(point("D").y).toBeGreaterThan(point("C").y);
});

test("node selection, inspector, settings popover, fold, and on-node add relative", async () => {
  stubWorker();
  const centre = vi.fn(),
    select = vi.fn(),
    onAddRelative = vi.fn();
  render(
    <MemoryRouter>
      <QueryClientProvider client={queries}>
        <Tree
          graph={graph}
          s={{ role: "admin", csrfToken: "test", expiresAt: 1 }}
          f={{ timezone: "UTC" }}
          label={(p) => p.givenNames}
          centre={centre}
          select={select}
          focus="B"
          mode="centred"
          onAddRelative={onAddRelative}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  const click = async (text: string) =>
    fireEvent.click(await screen.findByText(text));

  fireEvent.click(await screen.findByTestId("nodeC"));
  await click("Set as focus person");
  await click("View relationship");
  expect(centre).toHaveBeenCalledWith("C");
  expect(select).toHaveBeenCalledWith("B", "C");

  // Direct manipulation "+" anchor on node B
  fireEvent.click(screen.getByLabelText("Add child (B)"));
  expect(onAddRelative).toHaveBeenCalledWith(
    expect.objectContaining({ id: "B" }),
    "child",
  );

  // Settings popover controls density & generations
  await click("View settings");
  await click("Detailed");
  await waitFor(() =>
    expect(screen.getByTestId("nodeD").textContent).toContain("1990"),
  );
  await click("+");
  await click("−");

  // Fold / Expand from inspector
  await click("Fold branch");
  await waitFor(() => expect(screen.queryByTestId("nodeD")).toBeNull());
  await click("Expand branch");
  await screen.findByTestId("nodeA");
});

test("in-canvas A/B relationship selection mode picks two nodes and queries", async () => {
  stubWorker();
  const select = vi.fn();
  render(
    <MemoryRouter>
      <QueryClientProvider client={queries}>
        <Tree
          graph={graph}
          s={{ role: "viewer", csrfToken: "test", expiresAt: 1 }}
          f={{ timezone: "UTC" }}
          label={(p) => p.givenNames}
          centre={vi.fn()}
          select={select}
          focus="B"
          mode="centred"
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Find relationship"));
  fireEvent.click(await screen.findByTestId("nodeA"));
  fireEvent.click(await screen.findByTestId("nodeD"));
  fireEvent.click(screen.getByRole("button", { name: "View relationship" }));
  expect(select).toHaveBeenCalledWith("A", "D");
});

test("generation conflicts use a linked display copy without changing the person", () => {
  const input = [
    { id: "A", x: 16, y: 16 },
    { id: "B", x: 16, y: 190 },
    { id: "D", x: 16, y: 364 },
  ];
  const edges = [
    { id: "AB", source: "A", target: "B" },
    { id: "BD", source: "B", target: "D" },
    { id: "partner", source: "A", target: "D" },
    { id: "another", source: "A", target: "D" },
  ];
  const { nodes, links } = occurrences(graph, input, edges, false);
  expect(nodes).toHaveLength(4);
  expect(nodes[3]).toMatchObject({ personId: "D", x: 220, y: 16 });
  expect(links.map((e) => e.target)).toEqual([
    "B",
    "D",
    nodes[3]!.id,
    nodes[3]!.id,
  ]);
  expect(input).toHaveLength(3);
  expect(edges[2]!.target).toBe("D");
});
