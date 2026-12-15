// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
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
import {
  chooseHandles,
  clearSavedPositions,
  inferRoleFromHandles,
  loadSavedPositions,
  savePositions,
} from "../../apps/web/src/components/treeCanvas";
import type { Graph } from "../../packages/domain/graph";

vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes,
    edges,
    nodeTypes,
    edgeTypes,
    onNodeClick,
    onNodesChange,
    onConnect,
    onEdgeClick,
  }: {
    nodes: {
      id: string;
      type?: string;
      position: { x: number; y: number };
      measured?: { width?: number; height?: number };
      data: Record<string, unknown>;
    }[];
    edges: { id: string; type?: string; data?: Record<string, unknown> }[];
    nodeTypes?: Record<
      string,
      ComponentType<{ data: Record<string, unknown> }>
    >;
    edgeTypes?: Record<
      string,
      ComponentType<{
        id: string;
        sourceX: number;
        sourceY: number;
        targetX: number;
        targetY: number;
        sourcePosition: string;
        targetPosition: string;
        data?: Record<string, unknown> | undefined;
      }>
    >;
    onNodeClick: (e: unknown, n: unknown) => void;
    onNodesChange?: (changes: unknown[]) => void;
    onConnect?: (c: {
      source: string;
      target: string;
      sourceHandle?: string;
      targetHandle?: string;
    }) => void;
    onEdgeClick?: (e: unknown, edge: { id: string }) => void;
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
            data-x={n.position.x}
            data-y={n.position.y}
            data-measured={
              n.measured ? `${n.measured.width}x${n.measured.height}` : ""
            }
            onClick={(e) => onNodeClick(e, n)}
          >
            {Custom ? <Custom data={n.data} /> : String(n.data.name ?? n.id)}
          </div>
        );
      })}
      {edges.map((edge) => {
        const CustomEdge =
          edge.type && edgeTypes ? edgeTypes[edge.type] : undefined;
        return (
          <div
            key={edge.id}
            data-testid={"edge" + edge.id}
            onClick={(e) => onEdgeClick?.(e, edge)}
          >
            {CustomEdge ? (
              <CustomEdge
                id={edge.id}
                sourceX={0}
                sourceY={0}
                targetX={100}
                targetY={100}
                sourcePosition="bottom"
                targetPosition="top"
                data={edge.data}
              />
            ) : null}
          </div>
        );
      })}
      <button
        type="button"
        data-testid="mock-measure-b"
        onClick={() =>
          onNodesChange?.([
            {
              type: "dimensions",
              id: "B",
              dimensions: { width: 204, height: 84 },
            },
          ])
        }
      >
        measure
      </button>
      <button
        type="button"
        data-testid="mock-drag-b"
        onClick={() =>
          onNodesChange?.([
            {
              type: "position",
              id: "B",
              position: { x: 420, y: 310 },
              dragging: false,
            },
          ])
        }
      >
        drag
      </button>
      <button
        type="button"
        data-testid="mock-connect-ac"
        onClick={() =>
          onConnect?.({
            source: "A",
            target: "C",
            sourceHandle: "right",
            targetHandle: "left",
          })
        }
      >
        connect
      </button>
    </div>
  ),
  Handle: ({
    children,
    isConnectable: _isConnectable,
    type: _type,
    position: _position,
    ...rest
  }: {
    children?: ReactNode;
    isConnectable?: boolean;
    type?: string;
    position?: string;
    [k: string]: unknown;
  }) => <div {...rest}>{children}</div>,
  BaseEdge: () => null,
  EdgeLabelRenderer: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  getSmoothStepPath: () => ["M0 0", 50, 50],
  ConnectionMode: { Loose: "loose" },
  Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
  Background: () => null,
  BackgroundVariant: { Dots: "dots" },
}));

afterEach(() => {
  cleanup();
  reset();
  localStorage.clear();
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

test("pure treeCanvas helpers infer roles, choose directional handles, and persist positions", () => {
  expect(inferRoleFromHandles("bottom", "top")).toBe("child");
  expect(inferRoleFromHandles("top", "bottom")).toBe("parent");
  expect(inferRoleFromHandles("right", "left")).toBe("partner");

  expect(chooseHandles("parent", { x: 0, y: 0 }, { x: 0, y: 200 })).toEqual({
    sourceHandle: "bottom",
    targetHandle: "top",
  });
  expect(chooseHandles("partner", { x: 0, y: 0 }, { x: 300, y: 0 })).toEqual({
    sourceHandle: "right",
    targetHandle: "left",
  });
  expect(chooseHandles("partner", { x: 300, y: 0 }, { x: 0, y: 0 })).toEqual({
    sourceHandle: "left",
    targetHandle: "right",
  });

  savePositions({ B: { x: 120, y: 240 } });
  expect(loadSavedPositions()).toEqual({ B: { x: 120, y: 240 } });
  const cleared = clearSavedPositions(loadSavedPositions(), ["B"]);
  expect(cleared).toEqual({});
  expect(loadSavedPositions()).toEqual({});
});

test("inferred siblings, branch collapse and non-overlapping same-generation positions", () => {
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
  expect(Math.abs(point("B").x - point("C").x)).toBeGreaterThanOrEqual(336);
  expect(point("D").y).toBeGreaterThan(point("C").y);
});

test("node drag persists position, auto-layout resets, connect infers role, and edge supports edit/disconnect", async () => {
  stubWorker();
  const centre = vi.fn(),
    select = vi.fn(),
    onAddRelative = vi.fn(),
    onConnectPeople = vi.fn(),
    onEditRelation = vi.fn(),
    onDeleteRelation = vi.fn();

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
          onConnectPeople={onConnectPeople}
          onEditRelation={onEditRelation}
          onDeleteRelation={onDeleteRelation}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  const click = async (text: string) =>
    fireEvent.click(await screen.findByText(text));

  // Dimensions reported by ReactFlow stay preserved across re-renders (preventing missing edges)
  fireEvent.click(await screen.findByTestId("mock-measure-b"));
  expect(screen.getByTestId("nodeB").getAttribute("data-measured")).toBe(
    "204x84",
  );
  fireEvent.click(await screen.findByTestId("nodeC"));
  expect(screen.getByTestId("nodeB").getAttribute("data-measured")).toBe(
    "204x84",
  );
  await click("Set as focus person");
  await click("View relationship");
  expect(centre).toHaveBeenCalledWith("C");
  expect(select).toHaveBeenCalledWith("B", "C");

  // Direct manipulation port click on node B
  fireEvent.click(screen.getByRole("button", { name: "Add child (B)" }));
  expect(onAddRelative).toHaveBeenCalledWith(
    expect.objectContaining({ id: "B" }),
    "child",
  );

  // Drag node B independently and persist position locally
  fireEvent.click(screen.getByTestId("mock-drag-b"));
  expect(screen.getByTestId("nodeB").getAttribute("data-x")).toBe("420");
  expect(loadSavedPositions()).toEqual({ B: { x: 420, y: 310 } });

  // Reset layout with Auto-layout button
  fireEvent.click(screen.getByRole("button", { name: "Auto-layout" }));
  expect(loadSavedPositions()).toEqual({});

  // Drag-to-connect port A -> C infers partner
  fireEvent.click(screen.getByTestId("mock-connect-ac"));
  expect(onConnectPeople).toHaveBeenCalledWith(
    expect.objectContaining({ id: "A" }),
    expect.objectContaining({ id: "C" }),
    "partner",
  );

  // Click an edge to edit or disconnect it
  fireEvent.click(screen.getByTestId("edgeAB"));
  fireEvent.click(screen.getByRole("button", { name: "Edit relationship" }));
  expect(onEditRelation).toHaveBeenCalledWith(
    expect.objectContaining({ id: "AB" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(onDeleteRelation).toHaveBeenCalledWith(
    expect.objectContaining({ id: "AB" }),
  );

  // Settings popover & fold
  await click("View settings");
  await click("Detailed");
  await waitFor(() =>
    expect(screen.getByTestId("nodeD").textContent).toContain("1990"),
  );
  await click("+");
  await click("−");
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
    { id: "B", x: 16, y: 202 },
    { id: "D", x: 16, y: 388 },
  ];
  const edges = [
    { id: "AB", source: "A", target: "B" },
    { id: "BD", source: "B", target: "D" },
    { id: "partner", source: "A", target: "D" },
    { id: "another", source: "A", target: "D" },
  ];
  const { nodes, links } = occurrences(graph, input, edges, false);
  expect(nodes).toHaveLength(4);
  expect(nodes[3]).toMatchObject({ personId: "D", x: 304, y: 16 });
  expect(links.map((e) => e.target)).toEqual([
    "B",
    "D",
    nodes[3]!.id,
    nodes[3]!.id,
  ]);
  expect(input).toHaveLength(3);
  expect(edges[2]!.target).toBe("D");
});
