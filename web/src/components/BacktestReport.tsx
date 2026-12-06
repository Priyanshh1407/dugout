// The backtest report, served on the site so reviewers don't need repo access.
// Used by /how-it-works (with a short explanation) and /backtest.
// Rendered at build time from src/content/backtest.md (written by pipeline/scripts/backtest.py).
import { readFileSync } from "node:fs";
import path from "node:path";
import Image from "next/image";
import Link from "next/link";
import { parse, type Inline } from "@/lib/miniMarkdown";

const Txt = ({ parts }: { parts: Inline[] }) => (
  <>{parts.map((p, i) => (p.t === "b" ? <strong key={i}>{p.v}</strong> : p.t === "code" ? <code key={i}>{p.v}</code> : <span key={i}>{p.v}</span>))}</>
);

export function BacktestReport({ intro }: { intro?: React.ReactNode }) {
  const blocks = parse(readFileSync(path.join(process.cwd(), "src/content/backtest.md"), "utf8"));
  return (
    <main className="page report">
      <p className="kicker"><Link href="/" className="txt">← Back to the match</Link></p>
      {intro}
      {blocks.map((b, i) => {
        switch (b.k) {
          case "h": return b.level === 1 && !intro ? <h1 key={i}><Txt parts={b.text} /></h1> : <h2 key={i}><Txt parts={b.text} /></h2>;
          case "p": return <p key={i}><Txt parts={b.text} /></p>;
          case "ul": return <ul key={i}>{b.items.map((it, j) => <li key={j}><Txt parts={it} /></li>)}</ul>;
          case "img": return <Image key={i} unoptimized src={`/${b.src}`} alt="Calibration: predicted win probability against the actual win rate, per 10% bucket" width={420} height={420} />;
          case "table": return (
            <div key={i} className="tbl">
              <table>
                <thead><tr>{b.head.map((c, j) => <th key={j} scope="col"><Txt parts={c} /></th>)}</tr></thead>
                <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Txt parts={c} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
      })}
    </main>
  );
}
