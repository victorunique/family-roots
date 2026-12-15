export function fixture(count = 1000) {
  const id = (i: number) =>
    "10000000-0000-4000-8000-" + String(i).padStart(12, "0");
  const people = Array.from({ length: count }, (_, i) => ({
    id: id(i),
    surname: "小树" + i,
    givenNames: "Rowan " + i,
    gender: i % 2 ? ("female" as const) : ("male" as const),
    version: 1,
  }));
  const edges = people.flatMap(({ id: childId }, i) =>
    [40, 41]
      .filter(
        (n) =>
          i >= n &&
          (i % 40 !== 0 || n === 40) &&
          ((i - n) % 40 !== 0 || n === 40),
      )
      .map((n) => ({
        id: id(count + i * 2 + n - 40),
        childId,
        parentId: id(i - n),
        kind: "biological" as const,
      })),
  );
  return { people, edges };
}
