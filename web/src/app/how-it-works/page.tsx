import type { Metadata } from "next";
import { BacktestReport } from "@/components/BacktestReport";

export const metadata: Metadata = { title: "How it works · Dugout", description: "How Dugout's odds are made, and how they were tested." };

export default function HowItWorks() {
  return (
    <BacktestReport
      intro={
        <section className="how" aria-label="How it works">
          <h1>How it works</h1>
          <ol>
            <li><b>Every ball is simulated.</b> From any moment, the rest of the match is played out 3,000 times, ball by ball, using each player&apos;s record from 852 T20 matches.</li>
            <li><b>A what-if changes one thing</b> (who bowls an over, who walks in) and replays the same 3,000 matches, so the difference is the decision, not luck.</li>
            <li><b>It was tested before you saw it:</b> on 634 chases from 2024 it never saw, its win odds beat a standard statistical model at the start of a chase. The full report is below.</li>
          </ol>
        </section>
      }
    />
  );
}
