"use client";
// Loads the precomputed JSON once and shares it. The page never shows a blank box:
// while loading there's a skeleton, and on failure a message with a retry.
import { createContext, useContext } from "react";
import type { MatchData } from "@/lib/match";
import type { ForkIndex } from "@/lib/whatif";

export type Narration = Record<string, { headline: string; text: string; source: string }>;
export type Explain = { glossary: Record<string, string>; moments: Record<string, Record<string, { text: string }>> };
export type Data = {
  match: MatchData;
  forks: ForkIndex & { by_start: Record<string, string[]> };
  narration: Narration;
  explain: Explain | null;
};

export const DataCtx = createContext<Data | null>(null);

export function useData(): Partial<Data> & { explain: Explain | null } {
  const d = useContext(DataCtx);
  return d ?? { explain: null };
}

export async function loadData(): Promise<Data> {
  const get = async <T,>(name: string): Promise<T> => {
    const r = await fetch(`/data/${name}`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.json() as Promise<T>;
  };
  const [match, forks, narration, explain] = await Promise.all([
    get<MatchData>("match.json"), get<Data["forks"]>("forks.json"),
    get<Narration>("narration.json"), get<Explain>("explain.json"),
  ]);
  return { match, forks, narration, explain };
}
