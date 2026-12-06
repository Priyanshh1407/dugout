/** "19.4" style over notation from legal balls bowled. */
export function oversFromBalls(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
