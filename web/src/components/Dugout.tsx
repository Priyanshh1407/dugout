"use client";
import { useEffect, useMemo, useState } from "react";
import { indexFromAt, positions, snapshot } from "@/lib/match";
import { BALL_MS, useReplay } from "@/lib/store";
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
  const { index, playing, speed, step, init, isStatic, fork } = useReplay();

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
  const s = snapshot(m, all[index]);
  const momentKey = `${s.pos.innings}.${Math.min(s.over, s.inn.balls.at(-1)!.over)}`;
  const overKey = `${s.pos.innings}.${s.inn.balls[s.pos.d]?.over ?? "end"}`;

  return (
    <DataCtx.Provider value={data}>
      <div className={`dugout${isStatic ? " static" : ""}`} data-phase={s.over >= 16 && !s.ended ? "death" : "normal"}>
        <div key={index} className="heartbeat" aria-hidden />
        <Scoreboard m={m} s={s} momentKey={momentKey} />
        <Controls m={m} all={all} />
        <div className="grid">
          <div className="col-main">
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
