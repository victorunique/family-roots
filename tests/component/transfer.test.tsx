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
import "../../packages/i18n";
import Transfer, {
  collect,
  combine,
  restore,
  chunks,
} from "../../apps/web/src/Transfer";
import { Demo } from "../../apps/demo/Demo";
import { blank } from "../../packages/exchange/model";
import { reset } from "../../apps/web/src/api";
const s = {
  role: "admin" as const,
  csrfToken: "test",
  expiresAt: Date.now() + 10000,
};
afterEach(() => {
  cleanup();
  reset();
  vi.unstubAllGlobals();
});
test("isolated demo edits in memory", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<Demo />);
  fireEvent.click(screen.getAllByText("Edit")[0]!);
  fireEvent.change(screen.getByLabelText("English name"), {
    target: { value: "Temporary" },
  });
  fireEvent.click(screen.getByText("Save"));
  screen.getByText(/· Temporary/);
  fireEvent.click(screen.getByText("Reset"));
  expect(screen.queryByText(/Temporary/)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(document.querySelector("input[type=file]")).toBeNull();
});
test("client paging, GEDCOM download, staged retries and cancellation", async () => {
  const send = vi.fn(async (path: string) =>
    Response.json({
      data: path.endsWith("copies")
        ? []
        : {
            revision: "r",
            rows: path.endsWith("people")
              ? Array.from({ length: 100 }, (_, i) => ({ id: i }))
              : [],
          },
    }),
  );
  vi.stubGlobal("fetch", send);
  const current = await collect(s);
  expect(current.d.people.length).toBe(100);
  expect(chunks([...current.d.people, { id: 101 }])).toHaveLength(2);
  expect(() => chunks([{ id: "🐼".repeat(65000) }])).toThrow();
  await expect(
    restore(s, current, "id", vi.fn(), () => true),
  ).rejects.toThrow();
  await restore(s, current, "id", vi.fn(), () => false);
  expect(send.mock.calls.at(-1)?.[0]).toContain("/commit");
  const d = blank();
  expect(() => combine(current, { d, read: current.read }, false)).toThrow();
  render(
    <MemoryRouter>
      <Transfer s={s} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText("GEDCOM 7.0"));
  await waitFor(() => screen.getByText(/Save file/));
  fireEvent.click(screen.getByText("Review import", { selector: "button" }));
  await screen.findByRole("alert");
});
