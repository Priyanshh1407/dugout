// Rules-based what-if parser. Runs when no LLM key is set or the LLM fails, and handles
// the common phrasings on its own: English, Hinglish, nicknames, small typos, and
// "X instead of Y" / "Y ki jagah X". It can only ever return valid actions or a
// clarifying question, so injected text can't make it say anything else.
import { HELP, ordinal, type Action, type Ctx, type ParseResult, type XI } from "./whatif";

type Mention = { name: string; display: string; team: string; start: number; end: number };

const UNSUPPORTED =
  /\b(got out|gets out|out on|dropped|drop(ped)? (a |the )?catch|rain(ed|s)?|toss|batted first|bat first|bowl(ed)? first|umpire|drs|review|won the match|say .* won)\b/;
const BOWL_VERBS =
  /\b(bowl|bowls|bowled|bowling|bowler|daal|daalta|daalte|daale|dal|dalta|dalte|dale|dena|dete|deta|diya|karwa|karwata|karwate|give|given|gave|keep|kept|save|saved|bring on|brought on|over to|in the \d+|for the \d+)\b/;
const BAT_VERBS =
  /\b(bat|bats|batted|batting|came in|come in|comes in|walk(s|ed)? in|send|sent|promote|promoted|bhej|bhejte|bhejo|bheja|bhejna|up the order|next in|in next|at number|at no|number \d|pehle)\b/;
const REPLACE_BEFORE = /\b(instead of|in place of|rather than|before|over|not)\b/; // chosen player comes first
const REPLACE_AFTER = /\b(ki jagah|ke jagah|ki jaga|ke bajaye|ki bajaye|replaced by|replace)\b/; // chosen comes after

const WORD_OVERS: [RegExp, number][] = [
  [/\b(last|final|aakhri|akhri|aakhiri|20th|twentieth) over\b/, 20],
  [/\b(the )?(last|final|aakhri|akhri) one\b/, 20],
  [/\b(penultimate|second[- ]last|2nd[- ]last|19th|nineteenth) over\b/, 19],
  [/\bnineteenth\b/, 19], [/\btwentieth\b/, 20], [/\beighteenth\b/, 18], [/\bseventeenth\b/, 17],
  [/\bsixteenth\b/, 16], [/\bfifteenth\b/, 15], [/\bfourteenth\b/, 14],
];

// Common words that are one typo away from a player alias ("agar" vs "axar") are never fuzzy-matched.
const NOT_NAMES = new Set(["agar", "kaha", "kaun", "kyun", "hota", "hote", "dete", "daal", "jagah", "pehle", "baad", "should", "would", "could", "bowl", "bowls", "over", "overs", "last", "next", "what", "when", "have", "send", "came", "come", "number", "instead", "place", "keep", "give", "final", "chahiye"]);

function normalise(text: string) {
  return ` ${text.toLowerCase().replace(/[’'`]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

function editDistance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Every player named in the text, in order. Longest alias wins; then fuzzy single words. */
function findPlayers(t: string, xi: XI): Mention[] {
  const all = Object.entries(xi).flatMap(([team, ps]) => ps.flatMap((p) => p.aliases.map((a) => ({ a, p, team }))));
  all.sort((x, y) => y.a.length - x.a.length);
  const taken = new Array(t.length).fill(false);
  const out: Mention[] = [];
  for (const { a, p, team } of all) {
    let from = 0;
    for (;;) {
      const i = t.indexOf(` ${a} `, from);
      if (i < 0) break;
      const s = i + 1, e = s + a.length;
      if (!taken.slice(s, e).some(Boolean)) {
        taken.fill(true, s, e);
        if (!out.some((m) => m.name === p.name)) out.push({ name: p.name, display: p.display, team, start: s, end: e });
      }
      from = e;
    }
  }
  // typos: a word of 4+ letters within 1 edit (2 for 7+) of a one-word alias
  const single = all.filter((x) => !x.a.includes(" ") && x.a.length >= 4);
  let pos = 0;
  for (const w of t.split(" ")) {
    const s = t.indexOf(w, pos);
    pos = s + w.length;
    if (w.length < 4 || taken[s] || /\d/.test(w) || NOT_NAMES.has(w)) continue;
    const best = single
      .map((x) => ({ ...x, dist: editDistance(w, x.a) }))
      .filter((x) => x.dist <= (w.length >= 7 ? 2 : 1) && x.dist < x.a.length / 3)
      .sort((x, y) => x.dist - y.dist)[0];
    if (best && !out.some((m) => m.name === best.p.name)) {
      out.push({ name: best.p.name, display: best.p.display, team: best.team, start: s, end: s + w.length });
      taken.fill(true, s, s + w.length);
    }
  }
  return out.sort((x, y) => x.start - y.start);
}

function findOver(t: string, ctx: Ctx): number | null {
  for (const [re, n] of WORD_OVERS) if (re.test(t)) return n;
  if (/\bnext over\b/.test(t)) return Math.min(ctx.over + 1, 20);
  if (/\b(this|current) over\b/.test(t)) return ctx.over;
  const ord = t.match(/\b(\d{1,2})(st|nd|rd|th)\b/);
  if (ord) return +ord[1];
  const over = t.match(/\bover (\d{1,2})\b/) ?? t.match(/\b(\d{1,2}) over\b/);
  if (over) return +over[1];
  const bare = t.match(/(?<!number |no |at )\b(\d{1,2})\b/);
  if (bare && BOWL_VERBS.test(t)) return +bare[1];
  return null;
}

/** Pick the player being brought in when the text names two ("X instead of Y"). */
function chosen(t: string, ms: Mention[]): Mention {
  if (ms.length < 2) return ms[0];
  const [a, b] = ms;
  const between = t.slice(a.end, b.start);
  if (REPLACE_AFTER.test(between) || /\breplace\b/.test(t.slice(0, a.start))) return b;
  if (REPLACE_BEFORE.test(between)) return a;
  return a;
}

export function fallbackParse(text: string, xi: XI, ctx: Ctx): ParseResult {
  const t = normalise(text.slice(0, 300));
  const clarify = (msg: string): ParseResult => ({ clarify: msg, source: "rules" });
  if (UNSUPPORTED.test(t)) return clarify(`Dugout can't change what happened on a ball, the toss or the weather. ${HELP}`);

  const ms = findPlayers(t, xi);
  if (!ms.length) return clarify(`I couldn't find a player's name in that. ${HELP}`);

  const over = findOver(t, ctx);
  const bowlIntent = BOWL_VERBS.test(t) || over !== null;
  const batIntent = BAT_VERBS.test(t);
  const pick = chosen(t, ms);

  let kind: "bowl" | "bat";
  if (bowlIntent && !batIntent) kind = "bowl";
  else if (batIntent && !bowlIntent) kind = "bat";
  else if (bowlIntent && batIntent) kind = over !== null ? "bowl" : "bat";
  else kind = pick.team === ctx.bowlingTeam ? "bowl" : "bat";

  if (kind === "bowl") {
    if (pick.team !== ctx.bowlingTeam)
      return clarify(`${pick.display} plays for ${pick.team}, who are batting in this innings, so they can't bowl. Pick one of ${ctx.bowlingTeam}'s bowlers.`);
    if (over === null) return clarify(`Which over should ${pick.display} bowl? For example: "${pick.display} bowls the 20th".`);
    if (over < 1 || over > 20) return clarify(`A T20 innings has 20 overs, so there's no ${ordinal(over)} over.`);
    const a: Action = { type: "bowl_over", bowler: pick.name, over };
    return { actions: [a], source: "rules" };
  }
  if (pick.team !== ctx.battingTeam)
    return clarify(`${pick.display} plays for ${pick.team}, who are bowling in this innings. Pick one of ${ctx.battingTeam}'s batters.`);
  return { actions: [{ type: "promote_batter", batter: pick.name }], source: "rules" };
}
