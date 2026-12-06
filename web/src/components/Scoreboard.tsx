"use client";
import { momentLine, show, surname, type MatchData, type Snapshot } from "@/lib/match";
import { PlayerName } from "./PlayerName";
import { Term } from "./Term";

const pct = (x: number) => `${Math.round(x * 100)}`;
const teamClass = (t: string) => (t === "India" ? "ind" : "pak");

export function Scoreboard({ m, s, momentKey, secret, summary }:
  { m: MatchData; s: Snapshot; momentKey: string; secret?: "bowler" | "batter" | null; summary?: string | null }) {
  const lastOver = s.pos.innings === 2 && s.over === 20 && !s.ended && s.need != null;
  const bat = s.inn.batting_team;
  const ind = m.teams.indexOf("India"), pak = m.teams.indexOf("Pakistan");
  return (
    <section className={`hero${lastOver ? " last-over" : ""}`} aria-label="Scoreboard">
      <div className="hero-main">
        <p className={`kicker ${teamClass(bat)}`}>
          {bat} <span className="kicker-sep">/</span> {s.pos.innings === 1 ? "1st innings" : `chasing ${s.target}`}
        </p>
        {lastOver && (
          <p className="need-hero" data-testid="need-hero">
            <b>{s.need}</b><span> needed off </span><b>{s.ballsLeft}</b>
          </p>
        )}
        <div className="score-row">
          <p className="score" aria-label={`${bat} ${s.score} for ${s.wickets}`}>
            <span key={`r${s.score}`} className="flip">{s.score}</span>
            <span className="score-w">/<span key={`w${s.wickets}`} className="flip">{s.wickets}</span></span>
          </p>
          <div className="overs">
            <span className="overs-n" data-testid="over-counter">{s.overs}</span>
            <span className="label">overs</span>
          </div>
        </div>
        <p className="moment" aria-live="polite">{momentLine(m, s)}</p>
        {summary && <p className="summary" data-testid="innings-summary">{summary}</p>}
        <dl className="stats">
          <div><dt><Term term="run rate" momentKey={momentKey} /></dt><dd>{s.rr?.toFixed(2) ?? "–"}</dd></div>
          {s.pos.innings === 2 ? (
            <>
              <div><dt><Term term="required rate" momentKey={momentKey} /></dt><dd>{s.rrr != null ? s.rrr.toFixed(2) : "–"}</dd></div>
              <div><dt>need</dt><dd>{s.need}<small> off {s.ballsLeft}</small></dd></div>
            </>
          ) : (
            <div><dt><Term term="powerplay" momentKey={momentKey} /></dt><dd>{s.over <= 6 ? `on · ${s.over}/6` : "done"}</dd></div>
          )}
          <div><dt><Term term="death overs" momentKey={momentKey} /></dt><dd>{s.over >= 16 ? `over ${s.over}` : `from 16`}</dd></div>
        </dl>
      </div>

      <aside className="hero-side">
        <div className="wp" aria-label="Win probability">
          <p className="label"><Term term="win probability" momentKey={momentKey} /></p>
          <div className="wp-nums">
            <p className="ind"><span>{pct(s.win[ind])}</span><small>%</small><em>India</em></p>
            <p className="pak"><span>{pct(s.win[pak])}</span><small>%</small><em>Pakistan</em></p>
          </div>
          <div className="wp-bar" aria-hidden>
            <i className="ind" style={{ width: `${s.win[ind] * 100}%` }} />
            <i className="tie" style={{ width: `${s.win[2] * 100}%` }} />
            <i className="pak" style={{ width: `${s.win[pak] * 100}%` }} />
          </div>
          {s.win[2] >= 0.005 && <p className="wp-tie">tie {pct(s.win[2])}%</p>}
        </div>

        <div className="crease">
          {s.batters.map((b, i) => (
            <p key={b.name} className={i === 0 ? "on-strike" : ""}>
              <span><PlayerName name={b.name} label={show(m, b.name)} role="bat" />{i === 0 && <b aria-label="on strike">*</b>}</span>
              <span className="num">{b.runs}<small> ({b.balls})</small></span>
            </p>
          ))}
          {secret === "batter" && <p className="your-call"><span>New batter</span><span>your call</span></p>}
          {secret === "bowler" && <p className="bowling your-call"><span>Next over</span><span>your call</span></p>}
          {s.bowler && !s.ended && <p className="bowling"><span><PlayerName name={s.bowler} label={surname(m, s.bowler)} role="bowl" /> to bowl</span>
            {s.freeHitNext && <span className="fh"><Term term="free hit" momentKey={momentKey}>free hit</Term></span>}</p>}
        </div>

        <ol className="chips" aria-label="Last six balls">
          {s.last.length === 0 && <li className="chip empty">–</li>}
          {s.last.map((c, i) => <li key={`${s.pos.d}-${i}`} className={`chip ${c.kind}`}>{c.label}</li>)}
        </ol>
      </aside>
    </section>
  );
}
