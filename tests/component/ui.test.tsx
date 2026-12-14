// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { BrowserRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { queries, reset } from "../../apps/web/src/api";
import { App } from "../../apps/web/src/App";
import "../../packages/i18n";
afterEach(() => {
  cleanup();
  reset();
  vi.unstubAllGlobals();
});
function mount() {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  return render(
    <BrowserRouter>
      <QueryClientProvider client={queries}>
        <App />
      </QueryClientProvider>
    </BrowserRouter>,
  );
}
const session = {
  role: "admin",
  csrfToken: "test",
  expiresAt: Date.now() + 10000,
};
const response = (data: unknown) => Response.json({ data });
const failure = (code: string) =>
  Response.json({ error: { code } }, { status: 401 });
const click = async (name: string) =>
  fireEvent.click(await screen.findByText(name));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
test("keyboard-friendly login, setup, initial profile and logout", async () => {
  let logged = false,
    initialized = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, opts: RequestInit) => {
      if (path.endsWith("/session"))
        return logged ? response(session) : failure("AUTH_REQUIRED");
      if (path.endsWith("/login")) {
        logged = String(opts.body).includes("right");
        return logged ? response(session) : failure("INVALID_CREDENTIALS");
      }
      if (path.endsWith("/settings")) {
        if (opts.method === "PATCH") initialized = true;
        return response({
          version: 1,
          initialized,
          nameZh: "",
          nameEn: initialized ? "Grove" : "",
          descriptionZh: "",
          descriptionEn: "",
          timezone: "UTC",
        });
      }
      if (path.endsWith("/logout")) return new Response(null, { status: 204 });
      return response([{ id: "1", nameEn: "Oak", gender: "female" }]);
    }),
  );
  mount();
  await click("简体中文");
  await click("English");
  fireEvent.change(screen.getByLabelText("Theme"), {
    target: { value: "dark" },
  });
  expect(document.documentElement.dataset.theme).toBe("dark");
  fireEvent.click(screen.getByLabelText("Show passcode"));
  fill("Passcode", "wrong");
  await click("Sign in");
  await screen.findByRole("alert");
  fill("Passcode", "right");
  await click("Sign in");
  await screen.findByText("Continue");
  await click("Continue");
  await screen.findByRole("alert");
  fill("Family name in English", "Grove");
  await click("Continue");
  await click("Back");
  await click("Continue");
  await click("Continue");
  fill("English name", "Oak");
  await click("Only administrators can see gender");
  await click("Set as focus person");
  await click("Create family tree");
  await screen.findByText("Grove");
  await click("Administration");
  await click("Family settings");
  await click("Save");
  await screen.findByText("Oak");
  await click("Add a person");
  await click("Name unknown");
  await click("Save");
  await waitFor(() => expect(screen.queryByText("Name unknown")).toBeNull());
  fireEvent.click(screen.getByLabelText("Sign out"));
  expect(await screen.findByText("Welcome back")).toBeTruthy();
});
test("unavailable and offline retry, viewer waiting, expiration", async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(response({ ...session, role: "viewer" }))
    .mockResolvedValueOnce(response({ initialized: false }));
  vi.stubGlobal("fetch", fetch);
  mount();
  await click("Try again");
  await screen.findByText(/hasn’t been set up/);
  fireEvent(window, new Event("expired"));
  await screen.findByText(/session has expired/);
});
import { resolvePair } from "../../packages/kinship";
import type { Graph } from "../../packages/domain/graph";
const tree: Graph = {
  people: [
    {
      id: "one",
      nameZh: "",
      nameEn: "June",
      version: 1,
      gender: "female",
      lifeStatus: "living",
      birthDate: { kind: "exact", date: "2005-01-03" },
      pinyin: "Jùn",
      nicknames: ["Jay"],
    },
    { id: "two", nameZh: "", nameEn: "Robin", version: 1, gender: "male" },
  ],
  relations: [
    {
      type: "parent",
      id: "rel",
      kind: "biological",
      childId: "one",
      parentId: "two",
      version: 1,
      certainty: "confirmed",
      status: "current",
      visibility: "family",
    },
  ],
  overrides: [],
};
function withFamily() {
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (e: { data: unknown }) => void;
      postMessage(data: { graph: Graph; from: string; to: string }) {
        queueMicrotask(() =>
          this.onmessage?.({
            data: resolvePair(data.graph, data.from, data.to),
          }),
        );
      }
      terminate() {}
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, opts: RequestInit) => {
      if (path.endsWith("/session")) return response(session);
      if (path.endsWith("/settings"))
        return response({
          version: 1,
          nameEn: "Our tree",
          initialized: true,
          timezone: "UTC",
        });
      if (path.endsWith("/impact")) return response({ relations: 1 });
      if (opts.method !== "GET") return response({ version: 2 });
      return response(
        path.includes("people")
          ? tree.people
          : path.includes("parent")
            ? tree.relations
            : [],
      );
    }),
  );
  history.replaceState(null, "", "/");
  mount();
}
test("search, profile, select and exchange speakers, alias, filters", async () => {
  withFamily();
  await click("People");
  await screen.findByText("June");
  fill("Search by name, nickname or pinyin", "jun");
  expect(screen.queryByRole("link", { name: "Robin" })).toBeNull();
  await click("Clear");
  await click("Filters");
  fill("Birth year from", "2000");
  fill("Birth year to", "2008");
  await click("June");
  await screen.findByText("Chinese zodiac");
  fireEvent.click(screen.getAllByRole("button", { name: "Relationships" })[1]!);
  await screen.findByText("爸爸");
  await click("Swap A and B");
  await screen.findAllByText("女儿");
  fireEvent.click(screen.getAllByText("In our family")[0]!);
  fireEvent.change(screen.getAllByLabelText("English")[0]!, {
    target: { value: "Dear" },
  });
  fireEvent.click(screen.getAllByText("Save")[0]!);
  await click("Home");
  await click("June");
  await click("Add a relative");
  await click("Cancel");
  fireEvent.click(screen.getAllByText("Edit")[0]!);
  await click("Additional details");
  fill("Pinyin", "Jùn");
  await click("Save");
  await screen.findByText("Chinese zodiac");
});
test("administrator edits existing relationship and reviews deletion", async () => {
  withFamily();
  await click("June");
  fireEvent.click(screen.getAllByText("Edit")[1]!);
  await click("Save");
  await waitFor(() => expect(screen.queryByText("Cancel")).toBeNull());
  fireEvent.click(screen.getAllByText("Move to recycle bin").at(-1)!);
  await screen.findByText(/1 relationships/);
  await click("Cancel");
  await click("Add a relative");
  const type = screen.getAllByRole("combobox")[1]!;
  fireEvent.change(type, { target: { value: "asSibling" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Person" }), {
    target: { value: "two" },
  });
  await click("Save");
  await waitFor(() => expect(screen.queryByText("Cancel")).toBeNull());
});
