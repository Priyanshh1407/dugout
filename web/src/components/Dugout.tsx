"use client";
import { useEffect, useMemo, useState } from "react";
import { indexFromAt, inningsSummary, maskSnapshot, positions, snapshot } from "@/lib/match";
import { BALL_MS, useReplay, SIDE_KEY } from "@/lib/store";
import { CaptainsCall } from "./CaptainsCall";
import { Squad } from "./Squad";
import { DeathOvers } from "./DeathOvers";
import { Controls } from "./Controls";
import { DataCtx, loadData, type Data } from "./data";
import { Fork } from "./Fork";
import { Ladder } from "./Ladder";
import { Scoreboard } from "./Scoreboard";
import { Worm } from "./Worm";

export function Dugout() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { index, playing, speed, step, init, isStatic, fork, secret } = useReplay();

  // your side from last visit (?side=India|Pakistan|both in the URL wins, for sharing a link)
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("side");
    let v: string | null = q;
    try { v ??= localStorage.getItem(SIDE_KEY); } catch { /* private mode */ }
    if (v === "India" || v === "Pakistan" || v === "both") useReplay.getState().setSide(v, !!q);
  }, []);

  useEffect(() => {
    let live = true;
    loadData()
      .then((d) => {
        if (!live) return;
        const q = new URLSearchParams(window.location.search);
        const all = positions(d.match);
        init({
          index: indexFromAt(d.match, q.get("at")),
          total: all.length,
          overKeys: all.map((p) => `${p.innings}.${d.match.timeline.innings[p.innings - 1].balls[p.d]?.over ?? "end"}`),
          playing: false,
          isStatic: q.has("static"),
        });
        setData(d);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [attempt, init]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(step, BALL_MS / speed);
    return () => clearInterval(t);
  }, [playing, speed, step]);

  const all = useMemo(() => (data ? positions(data.match) : []), [data]);

  if (error)
    return (
      <div className="state">
        <p className="label">Couldn&apos;t load the match</p>
        <p className="moment">The floodlights tripped ({error}).</p>
        <button type="button" className="txt" onClick={() => { setError(null); setAttempt((a) => a + 1); }}>Try again</button>
      </div>
    );
  if (!data || !all[index])
    return (
      <div className="state" aria-busy="true">
        <div className="lamps" aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 70}ms` }} />)}</div>
        <p className="label">Switching on the floodlights</p>
      </div>
    );

  const m = data.match;
  const s = maskSnapshot(snapshot(m, all[index]), secret);
  const momentKey = `${s.pos.innings}.${Math.min(s.over, s.inn.balls.at(-1)!.over)}`;
  const death = s.over >= 16 && !s.ended;
  const wicket = s.lastBall?.dismissals.find((w) => w.counts)?.player_out ?? null;
  const overKey = `${s.pos.innings}.${s.inn.balls[s.pos.d]?.over ?? "end"}`;

  return (
    <DataCtx.Provider value={data}>
      <div className={`dugout${isStatic ? " static" : ""}`} data-phase={death ? "death" : "normal"}>
        <div key={index} className="heartbeat" aria-hidden />
        {death && <div className="heat" aria-hidden />}
        {wicket && (
          <p key={`w${index}`} className="wkt-flash" data-testid="wicket-banner" role="status">
            <b>WICKET</b><span>{m.display[wicket] ?? wicket}</span>
          </p>
        )}
        <Scoreboard m={m} s={s} momentKey={momentKey} secret={secret}
          summary={s.ended ? inningsSummary(m, s.pos.innings) : null} />
        <Controls m={m} all={all} />
        <Squad m={m} decisions={data.decisions} />
        <CaptainsCall m={m} all={all} data={data} />
        <div className="grid">
          <div className="col-main">
            {death && <DeathOvers m={m} s={s} overKey={overKey} />}
            <Worm m={m} all={all} index={index} />
            <Fork m={m} s={s} overKey={overKey} />
          </div>
          <div className="col-side">
            <Ladder s={s} ghost={fork && fork.fork.innings === s.pos.innings ? fork.fork.final : null} momentKey={momentKey} />
          </div>
        </div>
      </div>
    </DataCtx.Provider>
  );
}
