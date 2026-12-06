export default function Home() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: "2rem" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "var(--live-small)", letterSpacing: "0.2em", fontSize: "0.8rem" }}>
          IND v PAK · T20 WORLD CUP 2022 · MCG
        </p>
        <h1 style={{ fontFamily: "var(--display)", fontSize: "clamp(4rem, 18vw, 12rem)", lineHeight: 0.9, fontWeight: 800 }}>
          DUGOUT
        </h1>
        <p style={{ fontFamily: "var(--serif)", fontStyle: "italic", fontSize: "1.4rem", color: "var(--ink-dim)" }}>
          Make the captain&apos;s call before the captain does.
        </p>
      </div>
    </main>
  );
}
