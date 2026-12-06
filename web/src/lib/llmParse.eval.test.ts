// Golden-set eval against the real LLM. Not run in CI (no keys there). Run locally with keys in
// the repo-root .env (or GEMINI_API_KEY=... / GROQ_API_KEY=... in front of the command):
//   RUN_LLM_EVAL=1 npx vitest run src/lib/llmParse.eval.test.ts
// Pass mark: at least 27 of 30. Free tiers allow ~15 requests a minute, so calls are paced
// and a failed call is retried once after a pause; a call that still fails counts as WRONG.
import { expect, test } from "vitest";
import golden from "./__fixtures__/whatif_golden.json";
import xiJson from "../../public/data/xi.json";
import { llmConfigured, llmParse } from "./llmParse";
import type { Ctx, XI } from "./whatif";

const xi = xiJson as XI;
const GAP_MS = 4500, RETRY_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test.skipIf(!llmConfigured() || !process.env.RUN_LLM_EVAL)("LLM parser gets at least 27 of 30 golden phrasings right", { timeout: 900_000 }, async () => {
  let right = 0, failed = 0;
  const misses: unknown[] = [];
  for (const g of golden) {
    const ctx: Ctx = {
      innings: g.ctx.innings as 1 | 2, over: g.ctx.over,
      battingTeam: g.ctx.innings === 1 ? "Pakistan" : "India", bowlingTeam: g.ctx.innings === 1 ? "India" : "Pakistan",
    };
    let r = await llmParse(g.text, xi, ctx);
    if (!r) { await sleep(RETRY_MS); r = await llmParse(g.text, xi, ctx); }
    if (!r) failed++;
    const ok = !!r && (g.expect === "clarify" ? "clarify" in r : "actions" in r && JSON.stringify(r.actions) === JSON.stringify(g.expect));
    if (ok) right++; else misses.push({ text: g.text, want: g.expect, got: r });
    await sleep(GAP_MS);
  }
  console.log(`LLM golden set: ${right}/30 (${failed} calls failed)`, JSON.stringify(misses, null, 1));
  expect(right).toBeGreaterThanOrEqual(27);
});
