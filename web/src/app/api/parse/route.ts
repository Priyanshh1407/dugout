// The only live server code in Dugout: free-text what-if -> actions (or a clarifying question).
import { z } from "zod";
import xiJson from "../../../../public/data/xi.json";
import { llmConfigured, llmParse } from "@/lib/llmParse";
import { parseWhatIf } from "@/lib/parseWhatIf";
import type { Ctx, XI } from "@/lib/whatif";

const Body = z.object({
  text: z.string().trim().min(1).max(300),
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(1).max(20),
});

const xi = xiJson as XI;
const TEAMS = { 1: { batting: "Pakistan", bowling: "India" }, 2: { batting: "India", bowling: "Pakistan" } } as const;

export async function POST(request: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return Response.json({ error: "Send {text, innings, over}; text up to 300 characters." }, { status: 400 });
  }
  const ctx: Ctx = {
    innings: body.innings,
    over: body.over,
    battingTeam: TEAMS[body.innings].batting,
    bowlingTeam: TEAMS[body.innings].bowling,
  };
  const result = await parseWhatIf(body.text, xi, ctx, llmConfigured() ? llmParse : null);
  return Response.json(result);
}
