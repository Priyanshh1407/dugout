import { expect, test } from "vitest";
import { allScores, parseScore, shareLine } from "./share";

test("scores parse and are bounded by the decisions in the match", () => {
  expect(parseScore("3-1")).toEqual({ fan: 3, captain: 1 });
  expect(parseScore("21-0")).toEqual({ fan: 21, captain: 0 });
  expect(parseScore("20-5")).toBeNull();
  expect(parseScore("3_1")).toBeNull();
  expect(parseScore("abc")).toBeNull();
});
test("every possible score is prerendered once", () => {
  const all = allScores();
  expect(all).toHaveLength(253); // pairs with fan + captain <= 21
  expect(new Set(all).size).toBe(all.length);
});
test("share line", () => {
  expect(shareLine(3, 1)).toBe("I out-captained the captains 3–1");
  expect(shareLine(1, 2)).toBe("The captains beat me 2–1");
  expect(shareLine(1, 1)).toBe("Me 1, the captains 1: dead level");
});
