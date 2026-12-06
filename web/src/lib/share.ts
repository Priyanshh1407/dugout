// Share card (S1): the Captain's Call score travels in the URL (/share/3-1), so the link
// preview can show it. Scores are bounded by the 21 decision points in the match.
export const MAX_CALLS = 21;

export function parseScore(s: string): { fan: number; captain: number } | null {
  const mt = /^(\d{1,2})-(\d{1,2})$/.exec(s);
  if (!mt) return null;
  const fan = +mt[1], captain = +mt[2];
  return fan + captain <= MAX_CALLS ? { fan, captain } : null;
}

export function allScores(): string[] {
  const out: string[] = [];
  for (let f = 0; f <= MAX_CALLS; f++) for (let c = 0; f + c <= MAX_CALLS; c++) out.push(`${f}-${c}`);
  return out;
}

export function shareLine(fan: number, captain: number): string {
  if (fan > captain) return `I out-captained the captains ${fan}–${captain}`;
  if (fan < captain) return `The captains beat me ${captain}–${fan}`;
  return `Me ${fan}, the captains ${captain}: dead level`;
}
