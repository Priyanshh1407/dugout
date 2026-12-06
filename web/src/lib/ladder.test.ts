import { expect, test } from "vitest";
import { placeLadder } from "./ladder";

test("runs map to pixels at true scale", () => {
  const p = placeLadder([{ id: "score", runs: 0 }, { id: "proj", runs: 152 }], { pxPerRun: 2 });
  expect(p.find((x) => x.id === "proj")!.y).toBeCloseTo(304, 1);
});

test("close labels never overlap", () => {
  const p = placeLadder([{ id: "proj", runs: 158 }, { id: "target", runs: 160 }], { pxPerRun: 2, labelH: 14 });
  const [a, b] = p;
  expect(a.side !== b.side || Math.abs(a.labelY - b.labelY) >= 14).toBe(true);
});

test("three markers on top of each other stay readable and markers don't move", () => {
  const p = placeLadder(
    [{ id: "a", runs: 150 }, { id: "b", runs: 151 }, { id: "c", runs: 152 }, { id: "d", runs: 152 }],
    { pxPerRun: 2, labelH: 14 },
  );
  for (const x of p) expect(x.y).toBe(x.runs * 2);
  for (const side of ["left", "right"] as const) {
    const ys = p.filter((x) => x.side === side).map((x) => x.labelY).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(14);
  }
});
