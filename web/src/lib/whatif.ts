// What-if actions, the parser's result shape, and how a parsed action maps onto the
// precomputed fork grid. Shared by the live route (/api/parse) and the browser.
import { z } from "zod";

export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bowl_over"), bowler: z.string().min(1), over: z.number().int().min(1).max(20) }),
  z.object({ type: z.literal("promote_batter"), batter: z.string().min(1) }),
]);
export type Action = z.infer<typeof ActionSchema>;

export const ParseResultSchema = z.union([
  z.object({ actions: z.array(ActionSchema).min(1).max(3), source: z.enum(["llm", "rules"]) }),
  z.object({ clarify: z.string().min(1).max(300), source: z.enum(["llm", "rules"]) }),
]);
export type ParseResult = z.infer<typeof ParseResultSchema>;

export type Player = { name: string; display: string; aliases: string[] };
export type XI = Record<string, Player[]>;
export type Ctx = { innings: 1 | 2; over: number; battingTeam: string; bowlingTeam: string };

export const HELP =
  "Dugout can test two kinds of what-if: a different bowler for one of overs 14–20 (\"Rauf bowls the 20th\"), " +
  "or a different batter walking in after a wicket (\"send Karthik in next\").";

/** Same slug rule as pipeline/app/replay/grid.py, so ids line up. */
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const ordinal = (n: number) =>
  `${n}${n % 100 >= 10 && n % 100 <= 20 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;

/** True if every action names a real player in the right XI. */
export function actionsValid(actions: Action[], xi: XI, ctx: Ctx): string | null {
  for (const a of actions) {
    if (a.type === "bowl_over") {
      if (!xi[ctx.bowlingTeam]?.some((p) => p.name === a.bowler)) return `${a.bowler} isn't in ${ctx.bowlingTeam}'s XI.`;
    } else if (!xi[ctx.battingTeam]?.some((p) => p.name === a.batter)) {
      return `${a.batter} isn't in ${ctx.battingTeam}'s XI.`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------- fork lookup

export type ForkRow = {
  id: string; innings: number; start: { over: number; delivery: number }; kind: "bowl" | "promote";
  actions: Action[]; label: string; team: string; baseline: string;
  win: Record<string, number>; tie: number; final: { p10: number; p50: number; p90: number };
  worm: { over: number; p10: number; p50: number; p90: number }[]; delta: number;
};
export type Baseline = Omit<ForkRow, "id" | "kind" | "actions" | "label" | "team" | "baseline" | "delta">;
export type ForkIndex = { forks: Record<string, ForkRow>; baselines: Record<string, Baseline> };

export type Resolved =
  | { kind: "fork"; fork: ForkRow; note?: string }
  | { kind: "same"; baseline: string; message: string }
  | { kind: "clarify"; message: string };

export const FIRST_FORK_OVER = 14;
export const PROMOTE_AFTER_OVER = 6;

/**
 * Map parsed actions to a precomputed fork, from where the replay is now.
 * `at`: the current innings, over (1-based) and whether we're at the over's first ball.
 * `bowlingPlan`: who really bowled each over of the current innings (index 0 = over 1).
 */
export function resolveFork(
  actions: Action[],
  at: { innings: number; over: number; atOverStart: boolean; delivery: number },
  index: ForkIndex,
  bowlingPlan: string[],
  display: (name: string) => string = (n) => n,
  actualNextIn?: (delivery: number) => string | undefined,
): Resolved {
  if (actions.length !== 1) return { kind: "clarify", message: "Dugout tests one change at a time. Try just one of those." };
  const a = actions[0];

  if (a.type === "bowl_over") {
    const T = a.over;
    let S = at.atOverStart ? at.over : at.over + 1;
    if (T < S) return { kind: "clarify", message: `The ${ordinal(T)} over has already started. Pick a later over.` };
    let note: string | undefined;
    if (S < FIRST_FORK_OVER) {
      S = FIRST_FORK_OVER;
      note = `Bowling changes are tested from the start of over ${FIRST_FORK_OVER}.`;
    }
    if (T < S) return { kind: "clarify", message: `Dugout tests bowling changes for overs ${FIRST_FORK_OVER}–20.` };
    if (bowlingPlan[T - 1] === a.bowler)
      return { kind: "same", baseline: `${at.innings}-o${S}-base`, message: `${display(a.bowler)} did bowl the ${ordinal(T)}. That's what really happened.` };
    const fork = index.forks[`${at.innings}-o${S}-bowl-${T}-${slug(a.bowler)}`];
    if (fork) return { kind: "fork", fork, note };
    const before = bowlingPlan.slice(0, S - 1).filter((b) => b === a.bowler).length;
    if (before >= 4) return { kind: "clarify", message: `${display(a.bowler)} has already bowled 4 overs, the most a bowler can bowl in a T20.` };
    if (bowlingPlan[T - 2] === a.bowler || bowlingPlan[T] === a.bowler)
      return { kind: "clarify", message: `${display(a.bowler)} would bowl two overs in a row, which isn't allowed.` };
    return { kind: "clarify", message: `${display(a.bowler)} can't bowl the ${ordinal(T)} from here without breaking the bowling rules (4 overs each, none back to back).` };
  }

  // promote_batter: from the most recent wicket after over 6 in this innings
  const promos = Object.values(index.forks).filter(
    (f) => f.kind === "promote" && f.innings === at.innings && f.start.delivery <= at.delivery,
  );
  if (!promos.length)
    return { kind: "clarify", message: `Batting-order what-ifs open at each wicket after over ${PROMOTE_AFTER_OVER}. Try again after the next wicket.` };
  const d = Math.max(...promos.map((f) => f.start.delivery));
  const fork = index.forks[`${at.innings}-d${d}-promote-${slug(a.batter)}`];
  if (fork) return { kind: "fork", fork };
  if (actualNextIn?.(d) === a.batter)
    return { kind: "same", baseline: `${at.innings}-d${d}-base`, message: `${display(a.batter)} did walk in next. That's what really happened.` };
  return { kind: "clarify", message: `${display(a.batter)} was already batting, or already out, at the last wicket.` };
}
