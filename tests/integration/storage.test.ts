import { test, expect } from "vitest";
import { start } from "../runtime";
test("reservation budget and immutable R2 checksum, failed finalise retry", async ({
  onTestFinished,
}) => {
  const {
    mf,
    env: { MEDIA, DB },
  } = await start();
  onTestFinished(() => mf.dispose());
  const data = new TextEncoder().encode("%PDF-1.7\n%%EOF");
  const sha256 = await crypto.subtle.digest("SHA-256", data);
  await DB.prepare(
    "CREATE TABLE reservation (id INTEGER PRIMARY KEY,bytes INTEGER CHECK(bytes<=25),ready INTEGER)",
  ).run();
  await DB.prepare("INSERT INTO reservation VALUES(1,?,0)")
    .bind(data.length)
    .run();
  await expect(
    DB.prepare("UPDATE reservation SET bytes=bytes+?").bind(data.length).run(),
  ).rejects.toThrow();
  await MEDIA.put("test", data, { sha256 });
  expect(
    await MEDIA.put("test", data, { onlyIf: { etagDoesNotMatch: "*" } }),
  ).toBeNull();
  await expect(
    DB.batch([
      DB.prepare("UPDATE reservation SET ready=1"),
      DB.prepare("UPDATE reservation SET bytes=100"),
    ]),
  ).rejects.toThrow();
  expect(await DB.prepare("SELECT ready FROM reservation").first("ready")).toBe(
    0,
  );
  expect((await MEDIA.head("test"))?.size).toBe(data.length);
  await DB.prepare("UPDATE reservation SET ready=1 WHERE ready=0").run();
  expect(await DB.prepare("SELECT ready FROM reservation").first("ready")).toBe(
    1,
  );
});
