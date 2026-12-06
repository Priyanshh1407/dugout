// The decision logic behind /api/parse, kept out of the route file so it can be tested.
import { fallbackParse } from "./fallbackParser";
import type { LlmResult } from "./llmParse";
import type { Ctx, ParseResult, XI } from "./whatif";

/**
 * LLM first (if configured), rules second:
 * - LLM gave valid actions -> use them.
 * - LLM asked to clarify, or failed -> use the rules parser's answer (it may still find actions).
 * Both paths can only return validated actions or a clarifying question.
 */
export async function parseWhatIf(
  text: string,
  xi: XI,
  ctx: Ctx,
  llm: ((t: string, x: XI, c: Ctx) => Promise<LlmResult | null>) | null,
): Promise<ParseResult> {
  const rules = fallbackParse(text, xi, ctx);
  if (!llm) return rules;
  const out = await llm(text, xi, ctx);
  if (out && "actions" in out) return { actions: out.actions, source: "llm" };
  if ("actions" in rules) return rules;
  if (out && "clarify" in out) return { clarify: out.clarify, source: "llm" };
  return rules;
}
