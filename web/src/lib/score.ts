// Captain's Call scoring. The fan scores when their choice gave the deciding side a clearly
// higher win probability than the captain's (by more than 1 point); the captain scores the
// other way round. Same choice, or within 1 point: nobody scores. No call: nobody scores.
export const MARGIN = 0.01;

export type CallInput = { call: string | null; captain: string; win: Record<string, number> };
export type CallScore = { fan: 0 | 1; captain: 0 | 1 };

export function scoreCall({ call, captain, win }: CallInput): CallScore {
  if (!call || call === captain || win[call] == null || win[captain] == null) return { fan: 0, captain: 0 };
  const diff = win[call] - win[captain];
  if (diff > MARGIN) return { fan: 1, captain: 0 };
  if (diff < -MARGIN) return { fan: 0, captain: 1 };
  return { fan: 0, captain: 0 };
}

export function verdict(s: CallScore, call: string | null, captain: string): string {
  if (!call) return "No call. Nothing scored.";
  if (call === captain) return "Same call as the captain.";
  if (s.fan) return "You beat the captain.";
  if (s.captain) return "The captain was right.";
  return "Too close to call: within 1 point.";
}
