"use client";
// A player's name as a button: tap for what the simulator knows about them (S4).
// Same accessible popover as Tap-to-explain: Esc or a click outside closes, focus returns.
import { useEffect, useId, useRef, useState } from "react";
import { cardLines, type Card } from "@/lib/playerCard";

let cardsP: Promise<Record<string, Card>> | null = null;
const loadCards = () => {
  cardsP ??= fetch("/data/players.json").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  cardsP.catch(() => { cardsP = null; });
  return cardsP;
};

export function PlayerName({ name, label, role }: { name: string; label: string; role: "bat" | "bowl" | "all" }) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    loadCards().then((c) => setCard(c[name] ?? null)).catch(() => setCard(null));
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open, name]);

  const roles = role === "all" ? (["bat", "bowl"] as const) : [role];
  const what = role === "all" ? "profile" : role === "bat" ? "batting" : "bowling";
  const views = card ? roles.map((r) => ({ r, ...cardLines(card, r) })) : [];
  return (
    <span className="term-wrap">
      <button ref={btn} type="button" className="term player" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && (
        <div ref={box} id={id} role="dialog" aria-label={`${card?.display ?? label}: ${what}`} className="pop">
          <p className="pop-k">{card?.display ?? label} · {what}</p>
          {card === undefined && <p className="pop-def">…</p>}
          {card === null && <p className="pop-def">No record for this player.</p>}
          {views.map((v) => (
            <div key={v.r}>
              {role === "all" && <p className="pop-sub">{v.r === "bat" ? "Batting" : "Bowling"}</p>}
              {v.lines.length > 0 && <ul className="pop-list">{v.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
              <p className="pop-now">{v.basis}</p>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
