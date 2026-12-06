import { expect, test } from "vitest";
import { scoreCall, verdict } from "./score";

const win = { "Haris Rauf": 0.61, "Mohammad Nawaz": 0.55, "Iftikhar Ahmed": 0.555 };

test("call beats captain when its option has a clearly higher win probability", () => {
  expect(scoreCall({ call: "Haris Rauf", captain: "Mohammad Nawaz", win })).toEqual({ fan: 1, captain: 0 });
});
test("no call scores nothing", () => {
  expect(scoreCall({ call: null, captain: "Mohammad Nawaz", win })).toEqual({ fan: 0, captain: 0 });
});
test("captain scores when the fan's choice is clearly worse", () => {
  expect(scoreCall({ call: "Mohammad Nawaz", captain: "Haris Rauf", win })).toEqual({ fan: 0, captain: 1 });
});
test("within 1 point is a draw, and the same call is a draw", () => {
  expect(scoreCall({ call: "Iftikhar Ahmed", captain: "Mohammad Nawaz", win })).toEqual({ fan: 0, captain: 0 });
  expect(scoreCall({ call: "Mohammad Nawaz", captain: "Mohammad Nawaz", win })).toEqual({ fan: 0, captain: 0 });
});
test("hand calculation: the real 20th over (Pakistan 85.93% with Nawaz, 89.57% with Iftikhar)", () => {
  const w = { "Mohammad Nawaz": 0.8593, "Iftikhar Ahmed": 0.8957 };
  const s = scoreCall({ call: "Iftikhar Ahmed", captain: "Mohammad Nawaz", win: w }); // +3.64 points > 1
  expect(s).toEqual({ fan: 1, captain: 0 });
  expect(verdict(s, "Iftikhar Ahmed", "Mohammad Nawaz")).toBe("You beat the captain.");
});
