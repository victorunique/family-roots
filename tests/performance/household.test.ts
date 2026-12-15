import { test, expect } from "vitest";
import { harness } from "../helper";
import { seed } from "../seed";
test("five viewers and two administrators on local D1", async ({
  onTestFinished,
}) => {
  const { client, env, keys, dispose } = await harness();
  onTestFinished(dispose);
  const clients = Array.from({ length: 7 }, () => client());
  await Promise.all(
    clients.map((x, i) => x.login(i < 5 ? keys.viewer : keys.admin)),
  );
  const a = clients[5]!,
    b = clients[6]!;
  await a.req(
    "settings",
    { nameEn: "Oak", timezone: "UTC" },
    { method: "PATCH", version: 1 },
  );
  const { people } = await seed(env);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    await Promise.all(
      clients.map(async (reader) => {
        const start = performance.now();
        const result = await reader.req(
          "graph?section=" + (i % 2 ? "parent" : "people"),
        );
        samples.push(performance.now() - start);
        expect(result.status).toBe(200);
        expect(result.data).toHaveLength(100);
      }),
    );
  }
  const p95 = samples.sort((x, y) => x - y)[
    Math.ceil(samples.length * 0.95) - 1
  ]!;
  console.log("35 local reads p95 ms", p95);
  expect(p95).toBeLessThan(800);
  const change = (x: typeof a, givenNames: string) =>
    x.req(
      "people/" + people[0]!.id,
      { givenNames },
      { method: "PATCH", version: 1 },
    );
  const results = await Promise.all([change(a, "Bee"), change(b, "Jay")]);
  expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
}, 30000);
