"use client";
// The Fork: suggested what-ifs for this moment, a free-text box, and the answer:
// odds against reality, and the forked score band over the remaining overs.
import { useState } from "react";
import { scaleLinear } from "d3-scale";
import { fallbackParse } from "@/lib/fallbackParser";
import { show, type MatchData, type Snapshot } from "@/lib/match";
import { useReplay } from "@/lib/store";
import { FIRST_FORK_OVER, resolveFork, type Ctx, type ForkRow, type ParseResult, type XI } from "@/lib/whatif";
import { useData } from "./data";

type Status = { kind: "idle" } | { kind: "busy" } | { kind: "msg"; text: string };

function suggestions(m: MatchData, s: Snapshot, byStart: Record<string, string[]>, forks: Record<string, ForkRow>): ForkRow[] {
  const inn = s.inn;
  const S = s.atOverStart ? s.over : s.over + 1;
  const out: ForkRow[] = [];
  if (S >= FIRST_FORK_OVER && S <= 20) {
    const d = inn.balls.findIndex((b) => b.over === S);
    if (d >= 0) out.push(...(byStart[`${s.pos.innings}.${d}`] ?? []).slice(0, 3).map((id) => forks[id]));
  }
  // batting-order forks: only while we're still in the over the wicket fell
  const promo = Object.entries(byStart)
    .filter(([k]) => k.startsWith(`${s.pos.innings}.`))
    .map(([k, ids]) => ({ d: +k.split(".")[1], ids }))
    .filter(({ d, ids }) => forks[ids[0]]?.kind === "promote" && d <= s.pos.d && inn.balls[d - 1]?.over === s.over && s.pos.d - d < 6)
    .sort((a, b) => b.d - a.d)[0];
  if (promo) out.unshift(...promo.ids.slice(0, 2).map((id) => forks[id]));
  return out.slice(0, 3);
}

export function Fork({ m, s, overKey }: { m: MatchData; s: Snapshot; overKey: string }) {
  const { forks, narration } = useData();
  const { fork, setFork, secret } = useReplay();
  const [text, setText] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  if (!forks || !narration) return null;

  const chips = suggestions(m, s, forks.by_start, forks.forks);
  const plan = s.inn.bowling_plan.map((o) => o.bowler);
  const display = (n: string) => show(m, n);
  const ctx: Ctx = { innings: s.pos.innings, over: Math.min(s.over, 20), battingTeam: s.inn.batting_team, bowlingTeam: s.inn.bowling_team };
  const nextIn = (d: number) => {
    const before = new Set(s.inn.balls.slice(0, d).flatMap((b) => [b.batter, b.non_striker]));
    const b = s.inn.balls.slice(d).flatMap((x) => [x.batter, x.non_striker]).find((n) => !before.has(n));
    return b;
  };

  const pick = (f: ForkRow, note?: string) => { setStatus({ kind: "idle" }); setFork({ fork: f, note, overKey }); };

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setStatus({ kind: "busy" });
    let parsed: ParseResult;
    try {
      const r = await fetch("/api/parse", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, innings: ctx.innings, over: ctx.over }), signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw new Error(String(r.status));
      parsed = await r.json();
    } catch {
      // static hosting or offline: the same rules parser, in the browser
      const xi = (await fetch("/data/xi.json").then((r) => r.json())) as XI;
      parsed = fallbackParse(text, xi, ctx);
    }
    if ("clarify" in parsed) return setStatus({ kind: "msg", text: parsed.clarify });
    const res = resolveFork(parsed.actions, { innings: s.pos.innings, over: s.over, atOverStart: s.atOverStart, delivery: s.pos.d },
      forks!, plan, display, nextIn);
    if (res.kind === "fork") pick(res.fork, res.note);
    else setStatus({ kind: "msg", text: res.message });
  }

  return (
    <section className="panel fork" aria-label="The Fork">
      <header className="panel-h">
        <span className="label">The Fork</span>
        <span className="panel-sub">What if the captain had called it differently?</span>
      </header>

      {secret ? (
        <p className="fork-hint">Suggestions return after your Captain&apos;s Call (they&apos;d give the answer away).</p>
      ) : chips.length > 0 ? (
        <div className="fork-chips" role="group" aria-label="Suggested what-ifs">
          {chips.map((f) => (
            <button key={f.id} type="button" onClick={() => pick(f)} aria-pressed={fork?.fork.id === f.id}>
              {f.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="fork-hint">Suggested what-ifs appear from over {FIRST_FORK_OVER}, and at every wicket after over 6. You can ask one any time.</p>
      )}

      <form className="ask" onSubmit={ask}>
        <label htmlFor="ask" className="sr">Ask a what-if</label>
        <input id="ask" value={text} onChange={(e) => setText(e.target.value)} maxLength={300}
          placeholder={s.pos.innings === 2 ? "agar Nawaz ki jagah Rauf last over daalta toh?" : "what if Arshdeep bowled the 20th"} />
        <button type="submit" disabled={status.kind === "busy"}>{status.kind === "busy" ? "Thinking…" : "Test it"}</button>
      </form>
      {status.kind === "msg" && <p className="fork-msg" role="status">{status.text}</p>}

      {fork && <ForkResult s={s} f={fork.fork} note={fork.note} onClear={() => setFork(null)} />}
    </section>
  );
}

function ForkResult({ s, f, note, onClear }: { s: Snapshot; f: ForkRow; note?: string; onClear: () => void }) {
  const { forks, narration } = useData();
  const base = forks!.baselines[f.baseline];
  const n = narration![f.id];
  const team = f.team;
  const cls = team === "India" ? "ind" : "pak";
  const real = base.win[team], alt = f.win[team];

  // score so far by over, then the two bands for the remaining overs
  const actual: { over: number; runs: number }[] = [{ over: 0, runs: 0 }];
  for (const b of s.inn.balls.slice(0, f.start.delivery)) {
    const last = actual[actual.length - 1];
    if (b.legal_balls % 6 === 0 && b.is_legal && b.legal_balls / 6 > last.over) actual.push({ over: b.legal_balls / 6, runs: b.score });
  }
  const top = Math.max(200, ...f.worm.map((w) => w.p90), ...base.worm.map((w) => w.p90));
  const W = 560, H = 220, P = { l: 36, r: 12, t: 10, b: 24 };
  const x = scaleLinear().domain([0, 20]).range([P.l, W - P.r]);
  const y = scaleLinear().domain([0, top]).range([H - P.b, P.t]);
  const from = actual[actual.length - 1];
  const band = (w: { over: number; p10: number; p90: number }[]) =>
    `M${x(from.over)},${y(from.runs)}` + w.map((b) => `L${x(b.over)},${y(b.p90)}`).join("") +
    [...w].reverse().map((b) => `L${x(b.over)},${y(b.p10)}`).join("") + "Z";
  const med = (w: { over: number; p50: number }[]) => `M${x(from.over)},${y(from.runs)}` + w.map((b) => `L${x(b.over)},${y(b.p50)}`).join("");

  return (
    <article className="fork-result" aria-label="Fork result">
      <p className="label live">Forked timeline</p>
      <h3 className="fork-head">{f.label}</h3>
      {note && <p className="fork-note">{note}</p>}
      <p className="fork-text">{n?.text}</p>

      <div className="odds" data-testid="fork-odds" aria-label={`${team} win: reality ${Math.round(real * 100)}%, fork ${Math.round(alt * 100)}%`}>
        <div className="odds-row"><span>Reality</span><i className={cls} style={{ width: `${real * 100}%` }} /><b>{Math.round(real * 100)}%</b></div>
        <div className="odds-row fork"><span>Fork</span><i className={cls} style={{ width: `${alt * 100}%` }} /><b>{Math.round(alt * 100)}%</b></div>
        <p className="odds-k">{team} win · {alt === real ? "no change" : `${alt > real ? "+" : "−"}${Math.abs(Math.round((alt - real) * 100))} points`}</p>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="bandchart" role="img"
        aria-label={`${s.inn.batting_team}'s projected total: reality ${Math.round(base.final.p50)}, fork ${Math.round(f.final.p50)}.`}>
        {[0, 50, 100, 150, 200].filter((v) => v <= top).map((v) => (
          <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={P.l - 6} y={y(v) + 4} className="tick" textAnchor="end">{v}</text></g>
        ))}
        {[0, 5, 10, 15, 20].map((o) => <text key={o} x={x(o)} y={H - 6} className="tick" textAnchor="middle">{o}</text>)}
        {s.inn.target && <line x1={P.l} x2={W - P.r} y1={y(s.inn.target)} y2={y(s.inn.target)} className="target" />}
        <path d={band(base.worm)} className="band-real" />
        <path d={band(f.worm)} className="band-fork" data-testid="fork-band" />
        <path d={med(base.worm)} className="med-real" />
        <path d={med(f.worm)} className="med-fork" />
        <path d={actual.map((a, i) => `${i ? "L" : "M"}${x(a.over)},${y(a.runs)}`).join("")} className="actual" />
      </svg>
      <p className="legend"><span className="k real" />reality, 80% range <span className="k fork" />fork <span className="k act" />what happened</p>
      <button type="button" className="txt" onClick={onClear}>Back to reality</button>
    </article>
  );
}
