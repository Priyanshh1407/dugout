import { expect, test } from "vitest";
import players from "../../public/data/players.json";
import { cardLines, type Card } from "./playerCard";

const card = (n: string) => (players as unknown as Record<string, Card>)[n];

test("Kohli's batting card reads the fitted numbers and shows the sample size", () => {
  const { lines, basis } = cardLines(card("V Kohli"), "bat");
  expect(lines).toEqual([
    "Hits fours more often than an average batter (1.11×)",
    "Hits sixes less often than an average batter (0.81×)",
    "Gets out less often than an average batter (0.72×)",
  ]);
  expect(basis).toContain("From 1,151 balls faced in T20s, 2022–2023");
});

test("a part-timer with few balls is flagged as close to average", () => {
  const { basis } = cardLines(card("V Kohli"), "bowl");
  expect(basis).toContain("From 6 balls bowled");
  expect(basis).toContain("pulled strongly toward average");
});

test("every one of the 22 players has a card with a sample size", () => {
  const all = Object.values(players as unknown as Record<string, Card>);
  expect(all).toHaveLength(22);
  for (const c of all) expect(cardLines(c, "bat").basis).toMatch(/\d|No batting record/);
});
