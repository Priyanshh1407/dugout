// /share/3-1: the page a shared link opens. Its link preview is opengraph-image.tsx.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allScores, parseScore, shareLine } from "@/lib/share";

export function generateStaticParams() {
  return allScores().map((score) => ({ score }));
}

export async function generateMetadata({ params }: { params: Promise<{ score: string }> }): Promise<Metadata> {
  const s = parseScore((await params).score);
  if (!s) return {};
  const title = `${shareLine(s.fan, s.captain)} · Dugout`;
  const description = "India v Pakistan, T20 World Cup 2022, ball by ball. Make the captain's call before the captain does.";
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default async function Share({ params }: { params: Promise<{ score: string }> }) {
  const s = parseScore((await params).score);
  if (!s) notFound();
  return (
    <main className="page share">
      <p className="label live">Captain&apos;s Call · India v Pakistan, MCG 2022</p>
      <h1 className="share-h">{shareLine(s.fan, s.captain)}.</h1>
      <p className="share-score" aria-hidden><b>{s.fan}</b><i>–</i><b>{s.captain}</b></p>
      <p className="moment">Scored by a simulator: a call wins if it gave the team a clearly better chance (by more than a point) than the captain&apos;s.</p>
      <p><Link href="/?at=2.14.0" className="share-cta">Make your own calls →</Link></p>
    </main>
  );
}
