import type { Metadata } from "next";
import { Big_Shoulders, IBM_Plex_Mono, Instrument_Serif } from "next/font/google";
import { RegisterSW } from "@/components/RegisterSW";
import "./globals.css";

const display = Big_Shoulders({ variable: "--font-display", subsets: ["latin"] });
const mono = IBM_Plex_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500", "600"] });
const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Dugout — replay the call",
  description: "Replay a T20 match ball by ball, test the captain's calls, and see the odds.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable} ${serif.variable}`}>
      <body>{children}<RegisterSW /></body>
    </html>
  );
}
