import type { Metadata } from "next";
import { BacktestReport } from "@/components/BacktestReport";

export const metadata: Metadata = { title: "Backtest · Dugout", description: "How the Dugout simulator was tested on 634 chases it never saw." };

export default function Backtest() {
  return <BacktestReport />;
}
