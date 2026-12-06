"use client";
// Win-probability worm: India's chance before every ball of the match. Above the
// midline India lead, below it Pakistan. The future is hatched; wickets are marked.
import { scaleLinear } from "d3-scale";
import { snapshot, type MatchData, type Pos } from "@/lib/match";

const W = 1000, H = 300, PAD = { l: 44, r: 16, t: 18, b: 30 };

export function Worm({ m, all, index }: { m: MatchData; all: Pos[]; index: number }) {
  const ind = m.teams.indexOf("India");
  const x = scaleLinear().domain([0, all.length - 1]).range([PAD.l, W - PAD.r]);
  const y = scaleLinear().domain([0, 1]).range([H - PAD.b, PAD.t]);
  const pts = all.map((p, i) => [x(i), y(snapshot(m, p).win[ind])] as const);
  const line = (a: readonly (readonly [number, number])[]) => a.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
  const past = pts.slice(0, index + 1);
  const area = `${line(past)}L${x(index).toFixed(1)},${y(0.5)}L${PAD.l},${y(0.5)}Z`;
  const n1 = m.timeline.innings[0].balls.length + 1;

  const wickets = all.flatMap((p, i) => {
    const b = m.timeline.innings[p.innings - 1].balls[p.d - 1];
    return i <= index && p.d > 0 && b?.dismissals.some((w) => w.counts) ? [i] : [];
  });
  const overTicks = all.flatMap((p, i) => {
    const inn = m.timeline.innings[p.innings - 1];
    const b = inn.balls[p.d], prev = inn.balls[p.d - 1];
    return b && (!prev || prev.over < b.over) && b.over % 5 === 1 && b.over > 1 ? [{ i, label: `${b.over - 1}` }] : [];
  });
  const now = snapshot(m, all[index]).win[ind];

  return (
    <figure className="panel worm">
      <figcaption className="panel-h">
        <span className="label">The worm</span>
        <span className="panel-sub">India&apos;s chance of winning, before every ball</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Win probability chart. India ${Math.round(now * 100)}% now.`}>
        <defs>
          <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" stroke="var(--ink)" strokeOpacity="0.07" strokeWidth="2" />
          </pattern>
          <linearGradient id="wormfill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--team-ind)" stopOpacity="0.35" />
            <stop offset="0.5" stopColor="var(--team-ind)" stopOpacity="0" />
            <stop offset="0.5" stopColor="var(--team-pak)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--team-pak)" stopOpacity="0.35" />
          </linearGradient>
          <filter id="glow"><feGaussianBlur stdDeviation="3" /></filter>
        </defs>
        <rect x={x(index)} y={PAD.t} width={Math.max(0, W - PAD.r - x(index))} height={H - PAD.t - PAD.b} fill="url(#hatch)" />
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={v === 0.5 ? "mid" : "grid"} />
            <text x={PAD.l - 8} y={y(v) + 4} className="tick" textAnchor="end">{v === 0.5 ? "50" : v > 0.5 ? `${v * 100}` : `${(1 - v) * 100}`}</text>
          </g>
        ))}
        <text x={PAD.l + 6} y={PAD.t + 12} className="side ind">India ahead</text>
        <text x={PAD.l + 6} y={H - PAD.b - 6} className="side pak">Pakistan ahead</text>
        <line x1={x(n1 - 0.5)} x2={x(n1 - 0.5)} y1={PAD.t} y2={H - PAD.b} className="break" />
        <text x={x(n1 - 0.5) + 6} y={H - 8} className="tick">India bat</text>
        <text x={PAD.l} y={H - 8} className="tick">Pakistan bat</text>
        {overTicks.map((t) => <text key={t.i} x={x(t.i)} y={H - 8} className="tick" textAnchor="middle">{t.label}</text>)}
        <path d={area} fill="url(#wormfill)" />
        <path d={line(past)} className="line-glow" filter="url(#glow)" />
        <path d={line(past)} className="line" />
        {wickets.map((i) => <circle key={i} cx={pts[i][0]} cy={pts[i][1]} r="4" className="wkt" />)}
        <line x1={x(index)} x2={x(index)} y1={PAD.t - 6} y2={H - PAD.b} className="now" />
        <circle cx={pts[index][0]} cy={pts[index][1]} r="5" className="now-dot" />
        <text x={Math.min(x(index) + 8, W - 60)} y={PAD.t + 2} className="now-t">NOW</text>
      </svg>
    </figure>
  );
}
