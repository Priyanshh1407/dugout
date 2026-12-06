"use client";
// Death Overs mode (overs 16-20): the headline and, for the over being bowled, the
// simulator's win probability for the bowling side with each bowler who could bowl it.
// Hidden while a Captain's Call is open, so the table can't give the answer away.
import type { MatchData, Snapshot } from "@/lib/match";
import { useReplay } from "@/lib/store";
import { useData } from "./data";

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

export function DeathOvers({ s, overKey }: { m: MatchData; s: Snapshot; overKey: string }) {
  const { death, forks } = useData();
  const { secret, setFork, fork } = useReplay();
  const table = death?.[`${s.pos.innings}.${s.over}`];
  const top = table ? Math.max(...table.rows.map((r) => r.win)) : 1;
  return (
    <section className="panel death" aria-labelledby="death-h">
      <div className="panel-h">
        <h2 id="death-h" className="death-h">DEATH OVERS.</h2>
        <span className="panel-sub">
          {s.pos.innings === 2 && s.need != null ? `${s.need} needed off ${s.ballsLeft}.` : `Over ${s.over} of 20. Every ball is a swing.`}
        </span>
      </div>
      {table && !secret && (
        <>
          <p className="label">{table.team}&apos;s chance of winning with each bowler for the {ordinal(s.over)}</p>
          <ol className="death-rows" data-testid="death-table">
            {table.rows.map((r) => {
              const f = forks?.forks[r.fork];
              const now = r.bowler === s.bowler;
              return (
                <li key={r.bowler} className={now ? "now" : ""}>
                  <button type="button" disabled={!f} aria-pressed={fork?.fork.id === r.fork}
                    onClick={() => f && setFork({ fork: f, overKey, note: s.atOverStart ? undefined : "Simulated from the start of this over." })}>
                    <span className="dn">{r.display}{now && <em> bowling</em>}</span>
                    <span className="dl">{r.overs_left} left</span>
                    <i style={{ width: `${(r.win / top) * 100}%` }} aria-hidden />
                    <b>{(r.win * 100).toFixed(1)}%</b>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="death-k">Tap a bowler to open that what-if. Gaps under about a point are within the simulator&apos;s noise.</p>
        </>
      )}
      {table && secret && <p className="death-k">The table appears once you&apos;ve made your call.</p>}
    </section>
  );
}
