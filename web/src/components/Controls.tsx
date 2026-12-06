"use client";
import { useMemo } from "react";
import { keyMoments, type MatchData, type Pos } from "@/lib/match";
import { useReplay } from "@/lib/store";

export function Controls({ m, all }: { m: MatchData; all: Pos[] }) {
  const { index, total, playing, speed, setPlaying, setSpeed, setIndex } = useReplay();
  const n1 = m.timeline.innings[0].balls.length + 1;
  const pos = all[index];
  const nextOver = () => {
    const inn = m.timeline.innings[pos.innings - 1];
    const cur = inn.balls[pos.d]?.over ?? 21;
    let i = index + 1;
    while (i < total - 1 && all[i].innings === pos.innings && (inn.balls[all[i].d]?.over ?? 21) === cur) i++;
    setIndex(i);
  };
  const moments = useMemo(() => keyMoments(m), [m]);
  return (
    <section className="controls" aria-label="Replay controls">
      <button type="button" className="play" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>
        <svg viewBox="0 0 24 24" aria-hidden>{playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
      </button>
      <div className="seg" role="group" aria-label="Speed">
        {([1, 4] as const).map((v) => (
          <button key={v} type="button" aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}×</button>
        ))}
      </div>
      <button type="button" className="txt" onClick={nextOver}>Next over →</button>
      <label className="scrub">
        <span className="sr">Replay position</span>
        <input type="range" min={0} max={total - 1} value={index} onChange={(e) => setIndex(+e.target.value)}
          style={{ ["--split" as string]: `${(n1 / total) * 100}%`, ["--at" as string]: `${(index / (total - 1)) * 100}%` }} />
      </label>
      <nav className="jumps" aria-label="Jump to">
        {moments.map((k) => (
          <button key={k.label} type="button" title={k.title} aria-current={k.index === index ? "step" : undefined}
            data-testid={`moment-${k.label}`} onClick={() => setIndex(k.index)}>{k.label}</button>
        ))}
      </nav>
    </section>
  );
}
