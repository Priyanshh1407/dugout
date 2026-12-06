"use client";
// Pick your side, and see both XIs. Your side decides whose Captain's Calls you make:
// India fans make Rohit's calls, Pakistan fans make Babar's, or take both.
import type { MatchData } from "@/lib/match";
import { useReplay, type Side } from "@/lib/store";
import { PlayerName } from "./PlayerName";
import type { Decision } from "./data";

const CAPTAIN: Record<string, string> = { India: "RG Sharma", Pakistan: "Babar Azam" };
const KEEPER: Record<string, string> = { India: "KD Karthik", Pakistan: "Mohammad Rizwan" };

export function Squad({ m, decisions }: { m: MatchData; decisions: Decision[] }) {
  const { side, setSide } = useReplay();
  const teams = m.timeline.match.teams;
  const count = (t: Side) => (t === "both" ? decisions.length : decisions.filter((d) => d.team === t).length);
  const captainOf = (t: string) => m.display[CAPTAIN[t]] ?? CAPTAIN[t];
  return (
    <section className="squad" aria-labelledby="squad-h" data-testid="squad">
      <div className="squad-top">
        <h2 id="squad-h" className="label">Your side</h2>
        <div className="side-pick" role="group" aria-label="Pick your side">
          {[...teams, "both"].map((t) => (
            <button key={t} type="button" aria-pressed={side === t} data-testid={`side-${t}`}
              onClick={() => setSide(t as Side)}>{t === "both" ? "Both" : t}</button>
          ))}
        </div>
        <p className="squad-k" data-testid="side-note">
          {side === "both"
            ? `You make every captain's call for both teams (${count("both")}).`
            : `You're ${captainOf(side)} today: you make ${side}'s ${count(side)} calls, and only those are scored.`}
        </p>
      </div>
      <details className="squads">
        <summary>See the full squads</summary>
        <div className="squad-cols">
          {teams.map((t) => (
            <div key={t} className={side === t ? "mine" : ""}>
              <p className="squad-team">{t}{side === t && <em> your side</em>}</p>
              <ol>
                {m.timeline.match.players[t].map((p) => (
                  <li key={p}>
                    <PlayerName name={p} label={m.display[p] ?? p} role="all" />
                    {p === CAPTAIN[t] && <abbr title="captain"> (c)</abbr>}
                    {p === KEEPER[t] && <abbr title="wicketkeeper"> (wk)</abbr>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        <p className="squad-k">Tap a player for what the simulator learned about them. Listed in batting order.</p>
      </details>
    </section>
  );
}
