// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import {
  act,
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
      return response([
        { id: "1", givenNames: "Oak", surname: "Smith", gender: "female" },
      ]);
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
  fill("Given name(s)", "Oak");
  fill("Surname", "Smith");
  await click("Only administrators can see gender");
  await click("Set as focus person");
  await click("Create family tree");
  await screen.findByText("Grove");
  await click("Administration");
  await click("Family settings");
  await click("Save");
  await screen.findByText("Oak Smith");
  await click("Add a person");
  const given = screen.getByLabelText<HTMLInputElement>("Given name(s)");
  const surname = screen.getByLabelText<HTMLInputElement>("Surname");
  expect(given.required && surname.required).toBe(true);
  expect(surname.closest("details")).toBeNull();
  fill("Given name(s)", "伟");
  fill("Surname", "欧阳");
  await click("Name unknown");
  expect([given.value, surname.value]).toEqual(["", ""]);
  expect(given.disabled && surname.disabled).toBe(true);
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
test("a late session response cannot undo a logout from another tab", async () => {
  const channel = { onmessage: vi.fn(), close: vi.fn() };
  vi.stubGlobal(
    "BroadcastChannel",
    vi.fn(function () {
      return channel;
    }),
  );
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response({ ...session, role: "viewer" }))
    .mockResolvedValueOnce(response({ initialized: false }))
    .mockReturnValueOnce(delayed);
  vi.stubGlobal("fetch", fetch);
  mount();
  const waiting = await screen.findByText(/hasn’t been set up/);
  const signal = (data: string) =>
    act(() => {
      channel.onmessage(new MessageEvent("message", { data }));
    });
  signal("refresh");
  expect(waiting.closest("main")?.hidden).toBe(true);
  signal("logout");
  await screen.findByText(/session has expired/);
  await act(async () => finish(response(session)));
  expect(screen.getByLabelText("Passcode")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(3);
});
import { resolvePair } from "../../packages/kinship";
import type { Graph } from "../../packages/domain/graph";
const tree: Graph = {
  people: [
    {
      id: "one",
      surname: "Oak",
      givenNames: "June",
      version: 1,
      gender: "female",
      lifeStatus: "living",
      birthDate: { kind: "exact", date: "2005-01-03" },
      nicknames: ["Jay"],
    },
    {
      id: "two",
      surname: "Oak",
      givenNames: "Robin",
      version: 1,
      gender: "male",
    },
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
  // jsdom does not implement native dialog methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  HTMLDialogElement.prototype.scrollTo = vi.fn();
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
      if (opts.method !== "GET") return response({ id: "created", version: 2 });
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
  vi.stubGlobal("innerWidth", 390);
  withFamily();
  await click("Family tree");
  await screen.findByText("Search by name or nickname");
  fill("Search by name or nickname", "jun");
  expect(screen.queryByRole("link", { name: "Robin Oak" })).toBeNull();
  await click("Clear");
  await click("Filters");
  fill("Birth year from", "2000");
  fill("Birth year to", "2008");
  fireEvent.click(screen.getAllByRole("link", { name: "June Oak" }).at(-1)!);
  await screen.findByText("Chinese zodiac");
  fireEvent.click(
    screen.getAllByRole("button", { name: "View relationship" })[1]!,
  );
  await screen.findByText("爸爸");
  await click("Swap A and B");
  await screen.findAllByText("女儿");
  fireEvent.click(screen.getAllByText("In our family")[0]!);
  fireEvent.change(screen.getAllByLabelText("English")[0]!, {
    target: { value: "Dear" },
  });
  fireEvent.click(screen.getAllByText("Save")[0]!);
  await click("Home");
  await click("June Oak");
  await click("Add a relative");
  fill("Relationship to June Oak", "parent");
  fill("Given name(s)", "An");
  const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
  expect(save.disabled).toBe(true);
  fill("Surname", "Xu");
  expect(save.disabled).toBe(false);
  await click("Cancel");
  fireEvent.click(screen.getAllByText("Edit")[0]!);
  await click("Additional details");
  expect(screen.getAllByLabelText("Surname")).toHaveLength(1);
  expect(screen.queryByLabelText("Pinyin")).toBeNull();
  expect(screen.queryByLabelText("Ancestral home")).toBeNull();
  expect(screen.queryByLabelText(/Biography in/)).toBeNull();
  fill("Biography", "Jùn 你好");
  await click("Save");
  await screen.findByText("Chinese zodiac");
});
test("administrator edits existing relationship and reviews deletion", async () => {
  withFamily();
  await click("June Oak");
  fireEvent.click(screen.getAllByText("Edit")[1]!);
  await click("Save");
  await waitFor(() => expect(screen.queryByText("Cancel")).toBeNull());
  fireEvent.click(screen.getAllByText("Move to recycle bin").at(-1)!);
  await screen.findByText(/1 relationships/);
  await click("Cancel");
  await click("Add a relative");
  await click("Link existing person");
  fill("Relationship to June Oak", "sibling");
  fireEvent.change(screen.getByRole("combobox", { name: "Person" }), {
    target: { value: "two" },
  });
  await click("Save");
  await waitFor(() => expect(screen.queryByText("Cancel")).toBeNull());
});

test("tree actions support new, duplicate and existing people without a second person request", async () => {
  vi.stubGlobal("innerWidth", 390);
  withFamily();
  await click("Family tree");
  fill("Focus person", "one");
  await click("Add spouse or partner");
  fill("Given name(s)", "Robin");
  fill("Surname", "Oak");
  fireEvent.click(await screen.findByRole("button", { name: /Use Robin Oak/ }));
  expect(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Person" }).value,
  ).toBe("two");
  fill("Status", "divorced");
  fill("Visibility", "admin");
  await click("Save");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await click("Add parent");
  fill("Given name(s)", "Sam");
  fill("Surname", "Elm");
  fill("Type", "adoptive");
  await click("Save and add another");
  await screen.findByText("Saved");
  expect(screen.getByLabelText<HTMLInputElement>("Given name(s)").value).toBe(
    "",
  );
  await click("Cancel");
  await click("Add sibling");
  await click("Link existing person");
  const modal = screen.getByRole("dialog");
  fireEvent.change(modal.querySelector('input[type="search"]')!, {
    target: { value: "Oak Robin" },
  });
  fill("Person", "two");
  fill("Relative age of June Oak", "b_older");
  await click("Save");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const posts = vi
    .mocked(fetch)
    .mock.calls.filter(([, opt]) => opt?.method === "POST");
  expect(posts.map(([path]) => path)).toEqual(
    Array(3).fill("/api/v1/relationships"),
  );
  const bodies = posts.map(([, opt]) => JSON.parse(String(opt?.body)));
  expect(bodies[0]).toMatchObject({
    type: "partner",
    kind: "marriage",
    aId: "one",
    bId: "two",
    status: "divorced",
    visibility: "admin",
  });
  expect(bodies[0]).not.toHaveProperty("newPerson");
  expect(bodies[1]).toMatchObject({
    type: "parent",
    kind: "adoptive",
    childId: "one",
    parentId: "new",
    newPerson: { givenNames: "Sam", surname: "Elm" },
  });
  expect(bodies[2]).toMatchObject({
    type: "sibling",
    kind: "unknown",
    aId: "one",
    bId: "two",
    relativeOrder: "b_older",
  });
  expect(bodies[2]).not.toHaveProperty("status");
});

test("People can include an optional link when creating a person", async () => {
  vi.stubGlobal("innerWidth", 390);
  withFamily();
  await click("Family tree");
  await click("Add a person");
  fill("Given name(s)", "Sam");
  fill("Surname", "Elm");
  await click("Link this person to an existing family member");
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled,
  ).toBe(true);
  fill("Person", "two");
  fill("Relationship to Robin Oak", "child");
  await screen.findByText(/Sam Elm is a child of Robin Oak/);
  await click("Save");
  await screen.findByText("Add sibling");
  const writes = vi
    .mocked(fetch)
    .mock.calls.filter(([, opt]) => opt?.method === "POST");
  expect(writes).toHaveLength(1);
  expect(writes[0]![0]).toBe("/api/v1/relationships");
  expect(JSON.parse(String(writes[0]![1]?.body))).toMatchObject({
    type: "parent",
    parentId: "two",
    childId: "new",
    newPerson: { givenNames: "Sam", surname: "Elm" },
  });
});

test("a slow save does not navigate away from a directory the admin just opened", async () => {
  vi.stubGlobal("innerWidth", 390);
  withFamily();
  await click("Add a person");
  fill("Given name(s)", "Sam");
  fill("Surname", "Elm");
  let finish!: (response: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await click("Save");
  await click("Family tree");
  await screen.findByText("Search by name or nickname");
  await act(async () => finish(response({ id: "created", version: 1 })));
  expect(window.location.pathname).toBe("/tree");
});
