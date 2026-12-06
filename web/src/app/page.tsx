import { Dugout } from "@/components/Dugout";

export default function Home() {
  return (
    <>
      <div className="lights" aria-hidden>
        <span className="pylon l" />
        <span className="pylon r" />
        <svg className="oval" viewBox="0 0 1000 600" preserveAspectRatio="none">
          <ellipse cx="500" cy="300" rx="490" ry="290" />
          <ellipse cx="500" cy="300" rx="300" ry="170" />
        </svg>
      </div>
      <header className="mast">
        <h1 className="wordmark">DUGOUT</h1>
        <p className="mast-match">
          <span>India v Pakistan</span>
          <span>Men&apos;s T20 World Cup</span>
          <span>MCG · 23 Oct 2022</span>
        </p>
        <p className="mast-live"><i aria-hidden /> Replay</p>
      </header>
      <main className="page">
        <Dugout />
      </main>
      <footer className="foot">
        <p>
          Every number on this page comes from a ball-by-ball simulator fitted on 852 T20 matches
          and backtested on 634 chases from 2024 it never saw. Ball-by-ball data: Cricsheet.
        </p>
        <p className="foot-k">Make the captain&apos;s call before the captain does.</p>
      </footer>
    </>
  );
}
