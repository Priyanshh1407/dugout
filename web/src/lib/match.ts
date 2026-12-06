// The replay's view of the match: positions, the scoreboard at any position, and
// the one-line "what's happening" sentence. Pure functions, so they're easy to test.

export type Dismissal = { player_out: string; kind: string; counts: boolean };
export type Ball = {
  innings: number; over: number; ball_in_over: number; legal_balls: number;
  batter: string; non_striker: string; bowler: string;
  runs_batter: number; runs_extras: number; runs_total: number;
  extras: Record<string, number>; extra_type: string | null; is_legal: boolean;
  dismissals: Dismissal[]; score: number; wickets: number;
  target: number | null; runs_needed: number | null; balls_left: number | null;
  required_rate: number | null; run_rate: number; phase: string;
  free_hit: boolean; next_free_hit: boolean;
};
export type Innings = {
  number: number; batting_team: string; bowling_team: string; target: number | null;
  balls: Ball[]; bowling_plan: { over: number; bowler: string }[];
  final_score: number; final_wickets: number;
};
export type MatchData = {
  timeline: { match: { id: string; date: string; venue: string; teams: string[]; winner: string; players: Record<string, string[]> }; innings: Innings[] };
  teams: string[];
  worm: Record<string, number[][]>; // per innings, before each delivery: [win team0, win team1, tie, p10, p50, p90]
  final: number[];
  display: Record<string, string>;
};

export type Pos = { innings: 1 | 2; d: number }; // d = deliveries already bowled in that innings

export const inningsOf = (m: MatchData, n: number) => m.timeline.innings[n - 1];
export const show = (m: MatchData, name: string) => m.display[name] ?? name;
export const surname = (m: MatchData, name: string) => show(m, name).split(" ").slice(-1)[0];

/** Every stop of the replay: inn 1 before ball 0 .. after the last ball, then inn 2 the same. */
export function positions(m: MatchData): Pos[] {
  const out: Pos[] = [];
  for (const n of [1, 2] as const) for (let d = 0; d <= inningsOf(m, n).balls.length; d++) out.push({ innings: n, d });
  return out;
}

const legalAt = (inn: Innings, d: number) => (d === 0 ? 0 : inn.balls[d - 1].legal_balls);

/** "2.19.0" = innings 2 after 19.0 overs (cricket notation). Returns an index into positions(). */
export function indexFromAt(m: MatchData, at: string | null): number {
  const all = positions(m);
  const mt = at?.match(/^([12])\.(\d{1,2})\.([0-5])$/);
  if (!mt) return 0;
  const n = +mt[1] as 1 | 2;
  const want = +mt[2] * 6 + +mt[3];
  const inn = inningsOf(m, n);
  let d = 0;
  while (d < inn.balls.length && legalAt(inn, d) < want) d++;
  return all.findIndex((p) => p.innings === n && p.d === d);
}

export const oversText = (legal: number) => `${Math.floor(legal / 6)}.${legal % 6}`;

export type Chip = { label: string; kind: "dot" | "run" | "four" | "six" | "wicket" | "extra" };

export function chipFor(b: Ball): Chip {
  if (b.dismissals.some((w) => w.counts)) return { label: "W", kind: "wicket" };
  if (b.extra_type === "wides") return { label: `${b.runs_total > 1 ? b.runs_total : ""}wd`, kind: "extra" };
  if (b.extra_type === "noballs") return { label: `${b.runs_batter || ""}nb`, kind: "extra" };
  if (b.extra_type === "byes" || b.extra_type === "legbyes")
    return { label: `${b.runs_extras}${b.extra_type === "byes" ? "b" : "lb"}`, kind: "extra" };
  if (b.runs_batter === 6) return { label: "6", kind: "six" };
  if (b.runs_batter === 4) return { label: "4", kind: "four" };
  if (b.runs_total === 0) return { label: "·", kind: "dot" };
  return { label: String(b.runs_total), kind: "run" };
}

export type Snapshot = {
  pos: Pos; inn: Innings; score: number; wickets: number; legal: number; overs: string;
  over: number; atOverStart: boolean; ended: boolean;
  rr: number | null; target: number | null; need: number | null; ballsLeft: number | null; rrr: number | null;
  striker: string | null; nonStriker: string | null; bowler: string | null;
  batters: { name: string; runs: number; balls: number }[];
  last: Chip[]; freeHitNext: boolean; lastBall: Ball | null;
  win: number[]; proj: { p10: number; p50: number; p90: number };
};

export function snapshot(m: MatchData, pos: Pos): Snapshot {
  const inn = inningsOf(m, pos.innings);
  const { balls } = inn;
  const d = pos.d;
  const prev = d > 0 ? balls[d - 1] : null;
  const next = d < balls.length ? balls[d] : null;
  const score = prev?.score ?? 0, wickets = prev?.wickets ?? 0, legal = prev?.legal_balls ?? 0;
  const ended = d >= balls.length;
  const over = next?.over ?? prev?.over ?? 1;
  const atOverStart = !!next && (!prev || prev.over < next.over);
  const target = inn.target;
  const ballsLeft = target ? 120 - legal : null;
  const need = target ? Math.max(target - score, 0) : null;

  let striker: string | null = next?.batter ?? null, nonStriker: string | null = next?.non_striker ?? null;
  if (!next && prev) {
    const out = new Set(prev.dismissals.map((w) => w.player_out));
    striker = out.has(prev.batter) ? null : prev.batter;
    nonStriker = out.has(prev.non_striker) ? null : prev.non_striker;
  }
  const fig = (name: string) => {
    let runs = 0, faced = 0;
    for (const b of balls.slice(0, d)) if (b.batter === name) { runs += b.runs_batter; faced += b.extra_type === "wides" ? 0 : 1; }
    return { name, runs, balls: faced };
  };
  const rows = m.worm[String(pos.innings)];
  let row: number[];
  if (d < rows.length) row = rows[d];
  else if (pos.innings === 1) row = m.worm["2"][0];
  else row = [...m.final, score, score, score];
  const proj = d < rows.length || pos.innings === 2
    ? { p10: row[3], p50: row[4], p90: row[5] }
    : { p10: score, p50: score, p90: score }; // first innings over: its total is known

  return {
    pos, inn, score, wickets, legal, overs: oversText(legal), over, atOverStart, ended,
    rr: legal ? (score * 6) / legal : null, target, need, ballsLeft,
    rrr: target && ballsLeft ? ((need ?? 0) * 6) / ballsLeft : null,
    striker, nonStriker, bowler: next?.bowler ?? prev?.bowler ?? null,
    batters: [striker, nonStriker].filter((x): x is string => !!x).map(fig),
    last: balls.slice(Math.max(0, d - 6), d).map(chipFor),
    freeHitNext: !!prev?.next_free_hit && !ended,
    lastBall: prev, win: row.slice(0, 3), proj,
  };
}

/** One sentence for the current moment, from the snapshot (template; no AI needed). */
export function momentLine(m: MatchData, s: Snapshot): string {
  const team = s.inn.batting_team;
  const pair = s.batters.map((b) => `${surname(m, b.name)} ${b.runs} (${b.balls})`).join(" and ");
  const out = s.lastBall?.dismissals.find((w) => w.counts);
  if (s.pos.innings === 2 && s.ended) {
    const w = m.timeline.match.winner;
    return `${w} win${s.lastBall && s.lastBall.legal_balls === 120 ? " off the last ball" : ""}. ${s.score}/${s.wickets}.`;
  }
  if (s.ended) return `${team} finish on ${s.score}/${s.wickets}. ${s.inn.bowling_team} need ${s.score + 1} to win.`;
  if (s.pos.d === 0)
    return s.pos.innings === 1 ? `${team} to bat. Twenty overs to set a target.` : `${team} need ${s.target} to win from 20 overs.`;
  if (out) return `${surname(m, out.player_out)} is out. ${team} ${s.score}/${s.wickets}${pair ? `; ${pair} at the crease` : ""}.`;
  if (s.freeHitNext) return `Free hit next ball. ${pair} at the crease.`;
  if (s.pos.innings === 2) return `${s.need} needed off ${s.ballsLeft}. ${pair} at the crease.`;
  return `${team} ${s.score}/${s.wickets}. ${pair} at the crease.`;
}

/** While a Captain's Call is open, hide what would give the answer away: the bowler of the
 *  next over, or the batter who has just walked in (0 off 0 after a wicket). */
export function maskSnapshot(s: Snapshot, secret: "bowler" | "batter" | null): Snapshot {
  if (!secret) return s;
  if (secret === "bowler") return { ...s, bowler: null };
  const prev = s.lastBall ? [s.lastBall.batter, s.lastBall.non_striker] : [];
  return { ...s, batters: s.batters.filter((b) => prev.includes(b.name) || b.balls > 0 || b.runs > 0) };
}

/** One line when an innings ends: what happened, from the data. */
export function inningsSummary(m: MatchData, n: 1 | 2): string {
  const inn = inningsOf(m, n);
  const legal = new Map<string, number>(), wkts = new Map<string, number>();
  for (const b of inn.balls) {
    if (b.is_legal) legal.set(b.bowler, (legal.get(b.bowler) ?? 0) + 1);
    if (b.dismissals.some((w) => w.counts && w.kind !== "run out")) wkts.set(b.bowler, (wkts.get(b.bowler) ?? 0) + 1);
  }
  if (n === 1) {
    const best = [...wkts.entries()].sort((a, b) => b[1] - a[1]).filter(([, w]) => w >= 3);
    const who = best.map(([b, w]) => `${show(m, b)} ${w}`).join(", ");
    return `${inn.batting_team} finished on ${inn.final_score}/${inn.final_wickets}${who ? ` (${who} wickets)` : ""}. ${inn.bowling_team} need ${inn.final_score + 1}.`;
  }
  const last = inn.bowling_plan.find((p) => p.over === 20)?.bowler;
  const out = [...legal.entries()].filter(([b, l]) => l >= 24 && b !== last).map(([b]) => show(m, b));
  const list = out.length > 1 ? `${out.slice(0, -1).join(", ")} and ${out.at(-1)}` : out.join("");
  const lastLine = last && out.length ? ` ${inn.bowling_team} were left with ${show(m, last)} for the 20th: ${list} had bowled out.` : "";
  return `${m.timeline.match.winner} won off the last ball.${lastLine}`;
}

export type Moment = { label: string; title: string; index: number };

/** Jump chips to the drama, found in the data (not hard-coded positions). */
export function keyMoments(m: MatchData): Moment[] {
  const all = positions(m);
  const at = (innings: 1 | 2, d: number) => all.findIndex((p) => p.innings === innings && p.d === d);
  const chase = inningsOf(m, 2).balls;
  const out: Moment[] = [
    { label: "Toss", title: "Start of the match", index: 0 },
    { label: "Chase", title: "Start of India's chase", index: at(2, 0) },
  ];
  const fourth = chase.findIndex((b) => b.wickets === 4);
  if (fourth >= 0) out.push({ label: `${chase[fourth].score}/4`, title: `India ${chase[fourth].score}/4`, index: at(2, fourth + 1) });
  const sixes = chase.findIndex((b, i) => b.runs_batter === 6 && chase[i + 1]?.runs_batter === 6 && b.over >= 19);
  if (sixes >= 0) out.push({ label: `${surname(m, chase[sixes].batter)} v ${surname(m, chase[sixes].bowler)}`,
    title: `${show(m, chase[sixes].batter)}'s back-to-back sixes off ${show(m, chase[sixes].bowler)}`, index: at(2, sixes) });
  const last = chase.findIndex((b) => b.over === 20);
  if (last >= 0) out.push({ label: "Last over", title: "The 20th over", index: at(2, last) });
  const nb = chase.findIndex((b) => b.over === 20 && b.extra_type === "noballs");
  if (nb >= 0) out.push({ label: "Free hit", title: "After the no-ball: free hit", index: at(2, nb + 1) });
  // the last legal ball, backed up over any wides/no-balls bowled before it (2 off 1, then the wide)
  let lb = chase.length - 1;
  while (lb > 0 && !chase[lb - 1].is_legal) lb--;
  out.push({ label: "Last ball", title: "The final ball", index: at(2, lb) });
  return out.filter((x) => x.index >= 0);
}
