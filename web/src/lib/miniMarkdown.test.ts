import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { inline, parse } from "./miniMarkdown";

test("bold and code inline", () => {
  expect(inline("a **0.17** b `x`")).toEqual([
    { t: "text", v: "a " }, { t: "b", v: "0.17" }, { t: "text", v: " b " }, { t: "code", v: "x" }]);
});

test("the committed backtest report parses into its sections and tables", () => {
  const blocks = parse(readFileSync("src/content/backtest.md", "utf8"));
  const tables = blocks.filter((b) => b.k === "table");
  expect(blocks[0]).toMatchObject({ k: "h", level: 1 });
  expect(tables).toHaveLength(3);
  expect(tables[0].k === "table" && tables[0].rows).toHaveLength(3);         // three start points
  expect(tables[2].k === "table" && tables[2].rows).toHaveLength(10);        // ten calibration buckets
  expect(blocks.some((b) => b.k === "img" && b.src === "backtest_calibration.svg")).toBe(true);
  expect(blocks.some((b) => b.k === "ul")).toBe(true);
});
