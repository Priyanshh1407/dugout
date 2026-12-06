// The Chase ladder's layout: runs to pixels at true scale, and labels that never overlap.

export type LadderItem = { id: string; runs: number };
export type Placed = LadderItem & { y: number; side: "left" | "right"; labelY: number };

/**
 * `y` is the distance from the 0-run mark in px (runs × pxPerRun), so positions are
 * exact and comparable. Labels go on the right; if a label would collide with the
 * previous right-hand label, it moves to the left; if both sides are taken, it is
 * nudged up by one label height. Markers themselves never move.
 */
export function placeLadder(items: LadderItem[], opts: { pxPerRun: number; labelH?: number }): Placed[] {
  const labelH = opts.labelH ?? 14;
  const sorted = [...items].sort((a, b) => a.runs - b.runs);
  const last: Record<"left" | "right", number> = { left: -Infinity, right: -Infinity };
  return sorted.map((it) => {
    const y = it.runs * opts.pxPerRun;
    let side: "left" | "right" = "right";
    let labelY = y;
    if (labelY - last.right < labelH) {
      if (labelY - last.left >= labelH) side = "left";
      else {
        side = last.right <= last.left ? "right" : "left";
        labelY = last[side] + labelH;
      }
    }
    last[side] = labelY;
    return { ...it, y, side, labelY };
  });
}
