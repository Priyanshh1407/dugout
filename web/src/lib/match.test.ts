import { describe, expect, it, test } from "vitest";
import matchJson from "../../public/data/match.json";
import { chipFor, indexFromAt, inningsSummary, maskSnapshot, momentLine, positions, snapshot, type MatchData } from "./match";

const m = matchJson as unknown as MatchData;
const all = positions(m);
const at = (s: string) => snapshot(m, all[indexFromAt(m, s)]);

test("positions cover both innings, before the first ball to after the last", () => {
  expect(all[0]).toEqual({ innings: 1, d: 0 });
  expect(all.at(-1)).toEqual({ innings: 2, d: m.timeline.innings[1].balls.length });
});

test("at=2.19.0 is India before the 20th: 144/4, 16 needed off 6", () => {
  const s = at("2.19.0");
  expect([s.score, s.wickets, s.overs, s.need, s.ballsLeft]).toEqual([144, 4, "19.0", 16, 6]);
  expect(s.atOverStart).toBe(true);
  expect(s.bowler).toBe("Mohammad Nawaz");
});

test("31/4 after 6.1 overs (Axar run out, first ball of the 7th)", () => {
  const s = at("2.6.1");
  expect([s.score, s.wickets]).toEqual([31, 4]);
});

test("the first innings ends on 159/8 and the match on India's win", () => {
  const end1 = snapshot(m, { innings: 1, d: m.timeline.innings[0].balls.length });
  expect([end1.score, end1.wickets, end1.ended]).toEqual([159, 8, true]);
  const end2 = snapshot(m, all.at(-1)!);
  expect([end2.score, end2.wickets]).toEqual([160, 6]);
  expect(end2.win[m.teams.indexOf("India")]).toBe(1);
  expect(momentLine(m, end2)).toMatch(/^India win/);
});

test("win probabilities sum to 1 at every stop", () => {
  for (const p of all) {
    const w = snapshot(m, p).win;
    expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 3);
  }
});

test("ball chips", () => {
  const b = m.timeline.innings[1].balls;
  const six = b.find((x) => x.runs_batter === 6 && !x.extra_type)!;
  expect(chipFor(six)).toEqual({ label: "6", kind: "six" });
  const w = b.find((x) => x.dismissals.some((d) => d.counts))!;
  expect(chipFor(w).kind).toBe("wicket");
  expect(chipFor(b.find((x) => x.extra_type === "wides")!).label).toMatch(/wd$/);
});

test("bad ?at falls back to the start", () => {
  expect(indexFromAt(m, "nonsense")).toBe(0);
  expect(indexFromAt(m, null)).toBe(0);
});

describe("Phase 6 helpers", () => {
  it("hides the next bowler while a bowler call is open", () => {
    const s = snapshot(m, all[indexFromAt(m, "2.19.0")]);
    expect(s.bowler).toBe("Mohammad Nawaz");
    expect(maskSnapshot(s, "bowler").bowler).toBeNull();
    expect(maskSnapshot(s, null)).toBe(s);
  });
  it("hides the batter who just walked in while a batter call is open", () => {
    const i = all.findIndex((p) => p.innings === 2 && p.d === 117); // Hardik out, Karthik walks in
    const s = snapshot(m, all[i]);
    expect(s.batters.map((b) => b.name)).toContain("KD Karthik");
    expect(maskSnapshot(s, "batter").batters.map((b) => b.name)).toEqual(["V Kohli"]);
  });
  it("summarises both innings from the data", () => {
    expect(inningsSummary(m, 1)).toBe("Pakistan finished on 159/8 (Arshdeep Singh 3, Hardik Pandya 3 wickets). India need 160.");
    expect(inningsSummary(m, 2)).toBe(
      "India won off the last ball. Pakistan were left with Mohammad Nawaz for the 20th: Shaheen Shah Afridi, Naseem Shah, Haris Rauf and Shadab Khan had bowled out.");
  });
});
