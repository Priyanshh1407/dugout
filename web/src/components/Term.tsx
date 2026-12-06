"use client";
// Tap-to-explain: a dotted-underline term that opens a small popover.
// Real <button>; Enter/Space open, Esc or a click outside closes, focus returns.
import { useEffect, useId, useRef, useState } from "react";
import { useData } from "./data";

export function Term({ term, children, momentKey }: { term: string; children?: React.ReactNode; momentKey: string }) {
  const { explain } = useData();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); btn.current?.focus(); }
    };
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);

  const definition = explain?.glossary[term];
  const now = explain?.moments[momentKey]?.[term]?.text;
  return (
    <span className="term-wrap">
      <button ref={btn} type="button" className="term" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}>
        {children ?? term}
      </button>
      {open && (
        <div ref={box} id={id} role="dialog" aria-label={term} className="pop">
          <p className="pop-k">{term}</p>
          <p className="pop-def">{definition ?? "…"}</p>
          {now && <p className="pop-now"><span>In this match</span>{now}</p>}
        </div>
      )}
    </span>
  );
}
