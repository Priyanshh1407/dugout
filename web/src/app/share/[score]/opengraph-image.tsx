// The link preview for /share/<fan>-<captain>, generated at build time for every score.
import { ImageResponse } from "next/og";
import { allScores, parseScore, shareLine } from "@/lib/share";

export const alt = "Dugout: my Captain's Call score against the captains";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return allScores().map((score) => ({ score }));
}

export default async function Image({ params }: { params: Promise<{ score: string }> }) {
  const s = parseScore((await params).score) ?? { fan: 0, captain: 0 };
  const win = s.fan > s.captain;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
        background: "#0a0f0c", color: "#f2f4ee", padding: "64px 72px", fontFamily: "sans-serif",
        backgroundImage: "radial-gradient(circle at 15% -10%, rgba(255,244,214,0.18), transparent 45%), radial-gradient(circle at 85% -10%, rgba(255,244,214,0.18), transparent 45%)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, letterSpacing: 6, color: "#9aa59d" }}>
          <span style={{ color: "#f2f4ee", fontWeight: 800 }}>DUGOUT</span>
          <span>IND v PAK · MCG 2022</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, letterSpacing: 6, color: "#ff8a4c" }}>CAPTAIN&apos;S CALL</div>
          <div style={{ display: "flex", alignItems: "baseline", fontSize: 230, fontWeight: 800, lineHeight: 1 }}>
            <span style={{ color: win ? "#ff6a1a" : "#f2f4ee" }}>{s.fan}</span>
            <span style={{ color: "#5d6a61", margin: "0 28px" }}>–</span>
            <span>{s.captain}</span>
          </div>
          <div style={{ fontSize: 46, fontWeight: 700 }}>{shareLine(s.fan, s.captain)}</div>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#9aa59d" }}>Make the captain&apos;s call before the captain does.</div>
      </div>
    ),
    size,
  );
}
