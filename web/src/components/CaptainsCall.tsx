"use client";
// Captain's Call: when the replay reaches a decision point it pauses, and the fan picks the
// bowler (or the next batter) before the captain does. The call locks on tap. The captain's
// real choice lives in reveals.json, which is fetched only after the next ball is bowled.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { show, type MatchData, type Pos } from "@/lib/match";
import { scoreCall, verdict } from "@/lib/score";
import { shareLine } from "@/lib/share";
import { useReplay } from "@/lib/store";
import type { Data, Decision } from "./data";

type Reveals = Record<string, { actual: string; options: Record<string, string> }>;
type Done = { call: string | null; actual: string; win: Record<string, number>; fan: 0 | 1; captain: 0 | 1 };
type Saved = { fan: number; captain: number; done: Record<string, Done> };
type Pending = { d: Decision; call: string | null };

const KEY = "dugout.calls.v1";
const REVEAL_HOLD = 3500; // ms the replay waits on a reveal before the next card opens
const empty = (): Saved => ({ fan: 0, captain: 0, done: {} });

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "") as Saved;
    return s && typeof s.fan === "number" && s.done ? s : empty();
  } catch {
    return empty();
  }
}

let revealsP: Promise<Reveals> | null = null;
function fetchReveals(): Promise<Reveals> {
  revealsP ??= fetch("/data/reveals.json").then((r) => {
    if (!r.ok) throw new Error(`reveals.json: ${r.status}`);
    return r.json() as Promise<Reveals>;
  });
  revealsP.catch(() => { revealsP = null; }); // try again next time
  return revealsP;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const FRIENDS: [string, number][] = [["Aarav", 4], ["Meera", 3], ["Kabir", 1]]; // mock, labelled "demo data"

export function CaptainsCall({ m, all, data }: { m: MatchData; all: Pos[]; data: Data }) {
  const { index, playing, setPlaying, setSecret } = useReplay();
  const [saved, setSaved] = useState<Saved>(load);
  const [active, setActive] = useState<{ d: Decision; resume: boolean; ends: number } | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [reveal, setReveal] = useState<{ d: Decision; done: Done; at: number } | null>(null);
  const [queued, setQueued] = useState<Decision | null>(null);
  const [left, setLeft] = useState(0);
  const first = useRef<HTMLButtonElement>(null);

  // decisions by replay position; at the same position a batter walks in before the next over starts
  const side = useReplay((r) => r.side);
  const byIndex = useMemo(() => {
    const map = new Map<number, Decision[]>();
    for (const d of data.decisions) {
      if (side !== "both" && d.team !== side) continue; // only your team's calls
      const i = all.findIndex((p) => p.innings === d.innings && p.d === d.delivery);
      if (i >= 0) map.set(i, [...(map.get(i) ?? []), d].sort((a, b) => (a.kind === "batter" ? -1 : 1) - (b.kind === "batter" ? -1 : 1)));
    }
    return map;
  }, [data.decisions, all, side]);
  const indexOf = useMemo(() => new Map([...byIndex].flatMap(([i, ds]) => ds.map((d) => [d.id, i] as const))), [byIndex]);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(saved)); }, [saved]);

  // 1. Playback reaches a decision not yet called: pause and hide its answer straight away.
  useEffect(() => {
    if (active || queued || !playing) return;
    const d = byIndex.get(index)?.find((x) => !saved.done[x.id] && !pending.some((p) => p.d.id === x.id));
    if (!d) return;
    // Reacting to the replay clock reaching a decision is what this effect is for.
    setPlaying(false);
    setSecret(d.kind);
    setQueued(d); // eslint-disable-line react-hooks/set-state-in-effect
  }, [index, playing, active, queued, byIndex, saved.done, pending, setPlaying, setSecret]);

  // 2. Open the card. If the previous call is being revealed on this same ball (the 20th:
  //    Nawaz is revealed as Hardik falls), let the fan read the reveal first.
  const revealDue = pending.some((p) => index > (indexOf.get(p.d.id) ?? Infinity));
  useEffect(() => {
    if (!queued || active || revealDue) return;
    const wait = reveal ? Math.max(0, reveal.at + REVEAL_HOLD - Date.now()) : 0;
    const t = setTimeout(() => {
      setReveal(null);
      setActive({ d: queued, resume: true, ends: Date.now() + (queued.over >= 16 ? 8000 : 15000) });
      setQueued(null);
    }, wait);
    return () => clearTimeout(t);
  }, [queued, active, revealDue, reveal]);

  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);
  const lock = useCallback((call: string | null) => {
    const a = activeRef.current;
    if (!a) return;
    activeRef.current = null; // a second tap (or the timer) can't lock again
    setActive(null);
    setPending((p) => [...p, { d: a.d, call }]);
    setSecret(null);
    if (a.resume) setPlaying(true);
  }, [setPlaying, setSecret]);

  // countdown; no call before it ends counts as "no call"
  useEffect(() => {
    if (!active) return;
    first.current?.focus();
    const tick = () => {
      const ms = active.ends - Date.now();
      setLeft(Math.max(0, ms));
      if (ms <= 0) lock(null);
    };
    tick();
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
  }, [active, lock]);

  // reveal once the replay has moved past the decision's ball
  useEffect(() => {
    const due = pending.filter((p) => index > (indexOf.get(p.d.id) ?? Infinity));
    if (!due.length) return;
    let live = true;
    fetchReveals().then((rv) => {
      if (!live) return;
      const forks = data.forks;
      const add: Record<string, Done> = {};
      let fan = 0, captain = 0;
      for (const { d, call } of due) {
        const r = rv[d.id];
        if (!r) continue;
        const win = Object.fromEntries(Object.entries(r.options).map(([name, id]) =>
          [name, (forks.forks[id]?.win ?? forks.baselines[id]?.win)?.[d.team] ?? NaN]));
        const s = scoreCall({ call, captain: r.actual, win });
        add[d.id] = { call, actual: r.actual, win, ...s };
        fan += s.fan; captain += s.captain;
      }
      setSaved((v) => ({ fan: v.fan + fan, captain: v.captain + captain, done: { ...v.done, ...add } }));
      setPending((p) => p.filter((x) => !due.includes(x)));
      const lastDue = due.at(-1)!;
      if (add[lastDue.d.id]) setReveal({ d: lastDue.d, done: add[lastDue.d.id], at: Date.now() });
    }).catch(() => { /* reveals unavailable: keep pending, retry on the next ball */ });
    return () => { live = false; };
  }, [index, pending, indexOf, data.forks]);

  const [shared, setShared] = useState<string | null>(null);
  const share = async (fan: number, captain: number) => {
    const url = `${location.origin}/share/${fan}-${captain}`;
    const text = `${shareLine(fan, captain)} on Dugout, India v Pakistan 2022.`;
    try {
      if (navigator.share) { await navigator.share({ title: "Dugout", text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setShared("Link copied");
    } catch {
      setShared(url); // share sheet dismissed or clipboard blocked: show the link to copy by hand
    }
  };

  const waiting = pending.at(-1);
  const total = active ? (active.d.over >= 16 ? 8000 : 15000) : 1;

  return (
    <>
      <p className="vs" data-testid="vs-score">
        <span className="label">You vs the captain</span>
        <b>{saved.fan}</b><i>–</i><b>{saved.captain}</b>
        {(saved.fan > 0 || saved.captain > 0 || Object.keys(saved.done).length > 0) &&
          <>
            <button type="button" className="txt share-btn" data-testid="share" onClick={() => share(saved.fan, saved.captain)}>Share</button>
            <button type="button" className="txt" onClick={() => { setSaved(empty()); setReveal(null); }}>Reset</button>
          </>}
        {shared && <span className="share-note" role="status">{shared}</span>}
      </p>

      {active && (
        <section className={`call${active.d.over >= 16 ? " hot" : ""}`} role="dialog" aria-modal="false" aria-labelledby="call-q">
          <header className="call-h">
            <span className="label live">Captain&apos;s Call · {active.d.team}</span>
            <span className="call-clock" aria-hidden style={{ ["--p" as string]: left / total }}>{Math.ceil(left / 1000)}</span>
            <span className="sr">{Math.ceil(left / 1000)} seconds left</span>
          </header>
          <h2 id="call-q" className="call-q">{active.d.question}</h2>
          <p className="call-sub">Make the call before the captain does. It locks on tap.</p>
          <div className="call-opts">
            {active.d.options.map((o, i) => (
              <button key={o.name} ref={i === 0 ? first : undefined} type="button" data-testid="call-option" onClick={() => lock(o.name)}>
                <span className="call-name">{o.display}</span>
                <span className="call-meta">
                  {active.d.kind === "bowler"
                    ? `${o.overs ?? "0.0"}-${o.runs ?? 0}-${o.wickets ?? 0} · ${o.overs_left} left${o.economy != null ? ` · econ ${o.economy.toFixed(1)}` : ""}`
                    : `would bat at ${ordinal(o.slot ?? 0)}`}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!active && waiting && (
        <p className="call-dock" data-testid="call-status" role="status">
          <span className="label live">Locked</span>
          {waiting.call ? <>Your call: <b>{show(m, waiting.call)}</b>.</> : <>No call.</>} The captain&apos;s choice is revealed after the next ball.
        </p>
      )}

      {!active && !waiting && reveal && (
        <section className="call-dock reveal" aria-label="Captain's Call result">
          <button type="button" className="call-x" aria-label="Close" onClick={() => setReveal(null)}>×</button>
          <p className="label">{reveal.d.question}</p>
          <div className="rv">
            <p className={reveal.done.fan ? "win" : ""}>
              <span className="label">You</span>
              <b>{reveal.done.call ? show(m, reveal.done.call) : "No call"}</b>
              {reveal.done.call && <em>{reveal.d.team} {pct(reveal.done.win[reveal.done.call])}</em>}
            </p>
            <p className={reveal.done.captain ? "win" : ""} data-testid="captain-choice">
              <span className="label">Captain</span>
              <b>{show(m, reveal.done.actual)}</b>
              <em>{reveal.d.team} {pct(reveal.done.win[reveal.done.actual])}</em>
            </p>
          </div>
          <p className="rv-verdict">{verdict(reveal.done, reveal.done.call, reveal.done.actual)}</p>
          <p className="rv-k">{reveal.d.team}&apos;s chance of winning from here in the simulator, for each choice.</p>
          <ol className="friends" aria-label="Friends leaderboard (demo data)">
            {[["You", saved.fan] as [string, number], ...FRIENDS].sort((a, b) => b[1] - a[1]).map(([n, v]) => (
              <li key={n} className={n === "You" ? "me" : ""}><span>{n}</span><b>{v}</b></li>
            ))}
            <li className="demo">Friends: demo data</li>
          </ol>
        </section>
      )}
    </>
  );
}
