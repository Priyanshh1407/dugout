// The replay clock. Every component reads the position from here, so the whole page
// moves together on each ball.
import { create } from "zustand";
import type { ForkRow } from "./whatif";

export type ActiveFork = { fork: ForkRow; note?: string; overKey: string };

type Replay = {
  index: number;            // position in positions()
  total: number;
  overKeys: string[];       // "innings.over" for each position, to clear stale forks
  playing: boolean;
  speed: 1 | 4;
  isStatic: boolean;
  fork: ActiveFork | null;
  secret: "bowler" | "batter" | null; // a Captain's Call is open: hide its answer
  init: (o: { index: number; total: number; overKeys: string[]; playing: boolean; isStatic: boolean }) => void;
  setIndex: (i: number) => void;
  step: () => void;
  setPlaying: (p: boolean) => void;
  setSpeed: (s: 1 | 4) => void;
  setFork: (f: ActiveFork | null) => void;
  setSecret: (s: "bowler" | "batter" | null) => void;
  side: Side;               // whose captain's calls you make (picked in the squad panel)
  setSide: (s: Side, persist?: boolean) => void;
};

export type Side = "India" | "Pakistan" | "both";
export const SIDE_KEY = "dugout.side.v1";
export const BALL_MS = 1500;

export const useReplay = create<Replay>((set, get) => ({
  index: 0, total: 1, overKeys: [], playing: false, speed: 1, isStatic: false, fork: null, secret: null, side: "both",
  setSide: (side, persist = true) => { set({ side }); if (persist) try { localStorage.setItem(SIDE_KEY, side); } catch { /* private mode */ } },
  init: (o) => set({ ...o, fork: null }),
  setIndex: (i) => {
    const { total, overKeys, fork } = get();
    const index = Math.max(0, Math.min(total - 1, i));
    // a fork belongs to the over it was asked in; moving to another over clears it
    set({ index, fork: fork && overKeys[index] !== fork.overKey ? null : fork });
  },
  step: () => {
    const { index, total } = get();
    if (index >= total - 1) set({ playing: false });
    else get().setIndex(index + 1);
  },
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),
  setFork: (fork) => set({ fork }),
  setSecret: (secret) => set({ secret }),
}));
