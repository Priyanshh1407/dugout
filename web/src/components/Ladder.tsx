"use client";
// The Chase ladder: one vertical line from 0 runs up, at true scale (2 px per run).
// Current score, target, the simulator's median projected total with its 80% range,
// and the fork's projection as a ghost marker.
import { placeLadder } from "@/lib/ladder";
import type { Snapshot } from "@/lib/match";
import { Term } from "./Term";

export const PX_PER_RUN = 2;
const TOP_RUNS = 220, PAD_T = 14, PAD_B = 18;
const H = TOP_RUNS * PX_PER_RUN + PAD_T + PAD_B;
const CX = 120;

export function Ladder({ s, ghost, momentKey }: { s: Snapshot; ghost?: { p10: number; p50: number; p90: number } | null; momentKey: string }) {
  const Y = (runs: number) => H - PAD_B - runs * PX_PER_RUN;
  const items = [
    { id: "score", runs: s.score },
    { id: "proj", runs: Math.round(s.proj.p50) },
    ...(s.target ? [{ id: "target", runs: s.target }] : []),
    ...(ghost ? [{ id: "fork", runs: Math.round(ghost.p50) }] : []),
  ];
  const placed = placeLadder(items, { pxPerRun: PX_PER_RUN, labelH: 16 });
  const text: Record<string, string> = {
    score: `${s.score} now`, proj: `${Math.round(s.proj.p50)} projected`, target: `${s.target} target`, fork: `${Math.round(ghost?.p50 ?? 0)} fork`,
  };
  return (
    <figure className="panel ladder">
      <figcaption className="panel-h">
        <span className="label">Chase ladder</span>
        <span className="panel-sub">{s.pos.innings === 2 ? "runs, at true scale" : "projected total, at true scale"}</span>
      </figcaption>
      <svg viewBox={`0 0 260 ${H}`} role="img" data-testid="ladder"
        aria-label={`Score ${s.score}; projected ${Math.round(s.proj.p50)}, 80% range ${Math.round(s.proj.p10)} to ${Math.round(s.proj.p90)}${s.target ? `; target ${s.target}` : ""}.`}>
        {Array.from({ length: TOP_RUNS / 10 + 1 }, (_, i) => i * 10).map((r) => (
          <g key={r}>
            <line x1={CX - (r % 50 ? 4 : 9)} x2={CX} y1={Y(r)} y2={Y(r)} className="lt" />
            {r % 50 === 0 && <text x={CX - 14} y={Y(r) + 4} className="tick" textAnchor="end">{r}</text>}
          </g>
        ))}
        <line x1={CX} x2={CX} y1={Y(0)} y2={Y(TOP_RUNS)} className="spine" />
        <rect x={CX - 3} y={Y(s.score)} width="6" height={s.score * PX_PER_RUN} className="filled" />
        <rect x={CX + 10} y={Y(s.proj.p90)} width="10" height={Math.max(2, (s.proj.p90 - s.proj.p10) * PX_PER_RUN)} className="band" data-testid="ladder-band" />
        {ghost && <rect x={CX + 24} y={Y(ghost.p90)} width="10" height={Math.max(2, (ghost.p90 - ghost.p10) * PX_PER_RUN)} className="band-fork" />}
        {s.target && <line x1={CX - 26} x2={CX + 38} y1={Y(s.target)} y2={Y(s.target)} className="target" />}
        {placed.map((p) => {
          const left = p.side === "left";
          const tx = left ? CX - 34 : CX + 44;
          return (
            <g key={p.id} className={`mk mk-${p.id}`} data-testid={`ladder-${p.id}`} data-y={p.y}>
              <circle cx={p.id === "fork" ? CX + 29 : p.id === "proj" ? CX + 15 : CX} cy={Y(p.runs)} r={p.id === "score" ? 5 : 4} />
              <text x={tx} y={H - PAD_B - p.labelY + 4} textAnchor={left ? "end" : "start"}>{text[p.id]}</text>
            </g>
          );
        })}
      </svg>
      <p className="ladder-foot">
        Bracket: the simulator&apos;s <Term term="80% range" momentKey={momentKey} />, {Math.round(s.proj.p10)}–{Math.round(s.proj.p90)}.
      </p>
    </figure>
  );
}
