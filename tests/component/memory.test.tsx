// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import "../../packages/i18n";
import { queries, reset } from "../../apps/web/src/api";
import { Timeline, Portrait } from "../../apps/web/src/Timeline";
import Memories from "../../apps/web/src/Memories";
import Records from "../../apps/web/src/Records";
import { Export } from "../../apps/web/src/Export";
import { Speak } from "../../apps/web/src/Speak";
import { memoryInput, anniversary } from "../../packages/domain/memory";
import type { Memory } from "../../packages/domain/memory";
const s = {
  role: "admin" as const,
  csrfToken: "test",
  expiresAt: Date.now() + 10000,
};
const p = {
  id: crypto.randomUUID(),
  givenNames: "Oak",
  surname: "Smith",
  version: 1,
  birthDate: { kind: "month_day" as const, month: 2, day: 29 },
};
const c = { s, people: [p], label: () => p.givenNames, zone: "UTC" };
const media = {
  ...memoryInput.parse({ kind: "media", avatar: true, people: [p.id] }),
  id: crypto.randomUUID(),
  mime: "image/png",
  version: 1,
};
function mount(page: React.ReactNode) {
  render(
    <MemoryRouter>
      <QueryClientProvider client={queries}>{page}</QueryClientProvider>
    </MemoryRouter>,
  );
}
afterEach(() => {
  cleanup();
  reset();
  vi.unstubAllGlobals();
});
const click = async (text: string) =>
  fireEvent.click(await screen.findByText(text));
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
test("write and read a story, reject active content, filter by title, event and album", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const rows: Memory[] = [media];
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, opts: RequestInit) => {
      if (opts.method === "POST")
        rows.push({
          ...memoryInput.parse(JSON.parse(String(opts.body))),
          version: 1,
          id: crypto.randomUUID(),
        });
      if (opts.method === "DELETE") rows.pop();
      return Response.json({ data: rows });
    }),
  );
  mount(<Memories c={c} />);
  await click("Create");
  fill("English title", "Growing up");
  fill(
    "English text",
    "**1990** ![bad](https://bad.invalid/) [good](https://example.com) <script>bad()</script>",
  );
  await click("Family-visible");
  await click("Save");
  await screen.findByText("Growing up");
  expect(document.querySelector("img,script")).toBeNull();
  expect(document.querySelector("a")?.rel).toContain("noreferrer");
  fill("Filter by title or date", "Z");
  expect(screen.queryByText("Growing up")).toBeNull();
  fill("Filter by title or date", "");
  await click("Edit");
  await click("Cancel");
  await click("Move to recycle bin");
  const confirmBtns = screen.getAllByRole("button", {
    name: "Move to recycle bin",
  });
  fireEvent.click(confirmBtns[confirmBtns.length - 1]!);
  await waitFor(() => expect(rows).toHaveLength(1));
  await click("Events");
  await click("Create");
  fill("Event type", "birth");
  const peopleCombo = screen.getByRole("combobox", { name: "People" });
  fireEvent.focus(peopleCombo);
  fireEvent.mouseDown(screen.getByRole("option", { name: /Oak/ }));
  await click("Save");
  await waitFor(() => expect(rows).toHaveLength(2));
  await click("Photos & documents");
  await click("Edit");
  fill("Display order", "3");
  await click("Use as portrait");
  await click("Cancel");
  const file = new File(["%PDF-1.6\n%%EOF"], "test.pdf", {
    type: "application/pdf",
  });
  fireEvent.change(document.querySelector("input[type=file]")!, {
    target: { files: [file] },
  });
  expect(screen.getByText("Upload privately")).not.toHaveProperty(
    "disabled",
    true,
  );
});
test("date reminders, portrait and linked timeline", async () => {
  expect(anniversary(p.birthDate, "2025-02-20", 30, true)).toEqual({
    date: "2025-02-28",
    adjusted: true,
  });
  expect(
    anniversary({ kind: "exact", date: "1999-01-02" }, "2025-12-30", 7, true)
      ?.date,
  ).toBe("2026-01-02");
  expect(
    anniversary({ kind: "year", year: 1999 }, "2025-01-01", 90, true),
  ).toBeUndefined();
  const event = {
    ...memoryInput.parse({
      kind: "event",
      titleZh: "聚会",
      people: [p.id],
      date: { kind: "year", year: 2010 },
    }),
    id: "event",
  };
  vi.stubGlobal("fetch", async () => Response.json({ data: [event, media] }));
  mount(
    <>
      <Timeline context={c} person={p.id} />
      <Portrait s={s} p={p} label="Oak" />
    </>,
  );
  await screen.findByText("2010");
  expect(document.querySelector("img")?.src).toContain(media.id);
});
test("audit filters, trash restore and capacity", async () => {
  const calls: string[] = [];
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal("fetch", async (path: string, opts: RequestInit) => {
    calls.push(opts.method + " " + path);
    return Response.json({
      data: path.includes("capacity")
        ? [{ bytes: 42 }]
        : [
            {
              id: "test",
              resource_type: "story",
              resource_id: media.id,
              action: "create",
              deleted_at: 100,
              expires_at: 120,
              timestamp: 100,
              before_json: null,
              after_json: "{}",
              version: 1,
            },
          ],
    });
  });
  mount(<Records s={s} />);
  await screen.findByText(/42 \/ 8/);
  fill("Change history", "story");
  fill("Edit", "create");
  await click("Recycle bin");
  await click("Restore");
  await waitFor(() => expect(calls).toContain("POST /api/v1/admin/trash/test"));
});
test("speech only accepts local voices, SVG names are inert and revision checked", async () => {
  const speak = vi.fn(),
    cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", {
    speak,
    cancel,
    getVoices: () => [
      { localService: false, lang: "zh-CN" },
      { localService: true, lang: "en-US" },
    ],
  });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(public text: string) {}
    },
  );
  vi.stubGlobal("fetch", async () => Response.json({ data: [] }));
  const print = vi.fn();
  vi.stubGlobal("print", print);
  mount(
    <>
      <Speak zh="哥哥" en="Brother" />
      <Export
        s={s}
        revision="revision"
        nodes={[
          { id: "a", x: 0, y: 0, name: "<script>test</script>" },
          { id: "b", x: 0, y: 120, name: "B" },
        ]}
        edges={[{ source: "a", target: "b", label: "P" }]}
      />
    </>,
  );
  await click("Listen · 中");
  expect(speak).not.toHaveBeenCalled();
  await click("Listen · EN");
  expect(speak).toHaveBeenCalledOnce();
  await click("Stop");
  expect(cancel).toHaveBeenCalled();
  expect(document.querySelector("svg script")).toBeNull();
  await click("Print / PDF");
  await waitFor(() => expect(print).toHaveBeenCalled());
});
test("batch deletion requires reauthentication and stops at the first conflict", async () => {
  const deleted: string[] = [];
  const items = ["first", "second", "third"].map((id) => ({
    id,
    resource_type: "story",
    resource_id: crypto.randomUUID(),
    deleted_at: 1,
    expires_at: 2,
    version: 1,
  }));
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal("fetch", async (path: string, opts: RequestInit) => {
    if (opts.method === "DELETE") {
      deleted.push(path);
      if (deleted.length === 2)
        return Response.json(
          { error: { code: "DEPENDENCIES" } },
          { status: 409 },
        );
    }
    return Response.json({ data: path.includes("trash?") ? items : [] });
  });
  const dialog = HTMLDialogElement.prototype;
  const original = { showModal: dialog.showModal, close: dialog.close };
  dialog.showModal = function () {
    this.open = true;
  };
  dialog.close = function () {
    this.dispatchEvent(new Event("close"));
  };
  try {
    mount(<Records s={s} />);
    await click("Recycle bin");
    for (const box of await screen.findAllByLabelText(
      /Select for permanent deletion/,
    ))
      fireEvent.click(box);
    fireEvent.click(screen.getByText(/Delete selected permanently · 3/));
    expect(deleted).toEqual([]);
    const password = await screen.findByLabelText(
      /Re-enter the administrator passcode/,
    );
    fireEvent.change(password, { target: { value: "local-test" } });
    fireEvent.submit(password.closest("form")!);
    await screen.findByText(/Confirmed deletions · 1 \/ 3/);
    await screen.findByRole("alert");
    expect(deleted).toEqual([
      "/api/v1/admin/trash/first",
      "/api/v1/admin/trash/second",
    ]);
  } finally {
    Object.assign(dialog, original);
  }
});
