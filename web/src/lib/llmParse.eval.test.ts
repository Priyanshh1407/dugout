// Golden-set eval against the real LLM. Not run in CI (no keys there). Run locally:
//   GEMINI_API_KEY=... npx vitest run src/lib/llmParse.eval.test.ts
// or with GROQ_API_KEY. Pass mark: at least 27 of 30.
import { expect, test } from "vitest";
import golden from "./__fixtures__/whatif_golden.json";
import xiJson from "../../public/data/xi.json";
import { llmConfigured, llmParse } from "./llmParse";
import type { Ctx, XI } from "./whatif";

const xi = xiJson as XI;

test.skipIf(!llmConfigured())("LLM parser gets at least 27 of 30 golden phrasings right", { timeout: 300_000 }, async () => {
  let right = 0;
  const misses: unknown[] = [];
  for (const g of golden) {
    const ctx: Ctx = {
      innings: g.ctx.innings as 1 | 2, over: g.ctx.over,
      battingTeam: g.ctx.innings === 1 ? "Pakistan" : "India", bowlingTeam: g.ctx.innings === 1 ? "India" : "Pakistan",
    };
    const r = await llmParse(g.text, xi, ctx);
    const ok = g.expect === "clarify" ? !r || "clarify" in r : !!r && "actions" in r && JSON.stringify(r.actions) === JSON.stringify(g.expect);
    if (ok) right++; else misses.push({ text: g.text, got: r });
  }
  console.log(`LLM golden set: ${right}/30`, misses);
  expect(right).toBeGreaterThanOrEqual(27);
});
