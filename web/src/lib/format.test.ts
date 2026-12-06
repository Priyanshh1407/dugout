import { test, expect } from "vitest";
import { oversFromBalls } from "./format";

test("legal balls to over notation", () => {
  expect(oversFromBalls(0)).toBe("0.0");
  expect(oversFromBalls(43)).toBe("7.1");
  expect(oversFromBalls(120)).toBe("20.0");
});
