// Player cards: the simulator's fitted multipliers in plain words, always with the sample size.
// A multiplier compares the player with an average player in the same phase of the innings.
export type Card = {
  team: string; display: string; from: string; to: string;
  bat: { balls: number; four: number; six: number; wicket: number } | null;
  bowl: { balls: number; dot: number; four: number; six: number; wicket: number } | null;
};

const fmt = (n: number) => n.toLocaleString("en-IN");
const how = (x: number) => (x >= 1.05 ? "more often than" : x <= 0.95 ? "less often than" : "about as often as");

export function cardLines(c: Card, role: "bat" | "bowl"): { lines: string[]; basis: string } {
  const who = role === "bat" ? "an average batter" : "an average bowler";
  const s = role === "bat" ? c.bat : c.bowl;
  if (!s || s.balls === 0)
    return { lines: [], basis: `No ${role === "bat" ? "batting" : "bowling"} record in ${c.from}–${c.to}: the simulator treats ${c.display} as ${who}.` };
  const lines = role === "bat" && c.bat
    ? [`Hits fours ${how(c.bat.four)} ${who} (${c.bat.four.toFixed(2)}×)`,
       `Hits sixes ${how(c.bat.six)} ${who} (${c.bat.six.toFixed(2)}×)`,
       `Gets out ${how(c.bat.wicket)} ${who} (${c.bat.wicket.toFixed(2)}×)`]
    : c.bowl
      ? [`Bowls dot balls ${how(c.bowl.dot)} ${who} (${c.bowl.dot.toFixed(2)}×)`,
         `Concedes sixes ${how(c.bowl.six)} ${who} (${c.bowl.six.toFixed(2)}×)`,
         `Takes wickets ${how(c.bowl.wicket)} ${who} (${c.bowl.wicket.toFixed(2)}×)`]
      : [];
  const few = s.balls < 120 ? " That's few balls, so the numbers are pulled strongly toward average." : "";
  return { lines, basis: `From ${fmt(s.balls)} balls ${role === "bat" ? "faced" : "bowled"} in T20s, ${c.from}–${c.to}, compared with ${who} in the same phase.${few}` };
}
