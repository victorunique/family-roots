import { Lunar } from "lunar-typescript";
import { writeFileSync } from "node:fs";
const days = Array.from({ length: 201 }, (_, i) =>
  Lunar.fromYmd(1900 + i, 1, 1)
    .getSolar()
    .toYmd()
    .slice(5),
);
writeFileSync("packages/domain/spring.json", JSON.stringify(days));
