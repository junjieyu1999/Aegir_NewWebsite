import Anthropic from "@anthropic-ai/sdk";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC } from "~/lib/supabasePublic";

// AI help for coach training plans:
//   tidyPlan()  – a fast model rewrites one coach entry into short, consistent wording and flags gaps.
//   writeReport() – a stronger model writes the monthly report drafts from the month's data.
// Both return null when ANTHROPIC_API_KEY isn't set, so the pages keep working without AI.

export const TIDY_MODEL = "claude-haiku-5-5";
export const REPORT_MODEL = "claude-opus-5-5";

export const env = (k: string) => process.env[k] ?? (import.meta.env as Record<string, string | undefined>)[k];
export const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

let client: Anthropic | null | undefined;
export function ai(): Anthropic | null {
  if (client !== undefined) return client;
  const apiKey = env("ANTHROPIC_API_KEY");
  client = apiKey ? new Anthropic({ apiKey, timeout: 55_000, maxRetries: 1 }) : null;
  return client;
}
export function setAiForTests(c: Anthropic | null) { client = c; }

// Checks the caller's session token and level. The database decides the level (my_level).
export async function caller(request: Request, need: 1 | 2): Promise<{ sb: SupabaseClient; level: number } | Response> {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { error: "Please sign in again." });
  const sb = createClient(env("SUPABASE_URL") || SUPABASE_PUBLIC.url, SUPABASE_PUBLIC.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await sb.rpc("my_level");
  if (error) return json(/JWT/i.test(error.message) ? 401 : 500, { error: /JWT/i.test(error.message) ? "Please sign in again." : "Could not check your access." });
  const level = Number(data) || 0;
  if (level < need) return json(403, { error: need === 2 ? "This is for management only." : "Staff only." });
  return { sb, level };
}

// ---------------------------------------------------------------------------
// Tidy-up
// ---------------------------------------------------------------------------
export const SESSION_BLOCKS = ["warmup", "opener", "skills", "game", "fitness", "review"] as const;
export const BLOCK_NAMES: Record<string, string> = {
  warmup: "Warm-up", opener: "Game opener", skills: "Skills", game: "Game", fitness: "Fitness", review: "Review",
};
const TEXT_FIELDS = {
  session: ["theme", "goal", ...SESSION_BLOCKS],
  month: ["goal", "measure_1", "measure_2", "measure_3", "wk1_theme", "wk2_theme", "wk3_theme", "wk4_theme"],
} as const;
export type TidyKind = keyof typeof TEXT_FIELDS;

const objectSchema = (props: readonly string[]) => ({
  type: "object",
  properties: Object.fromEntries(props.map((p) => [p, { type: "string" }])),
  required: [...props],
  additionalProperties: false,
});
const tidySchema = (kind: TidyKind) => ({
  type: "object",
  properties: {
    fields: objectSchema(TEXT_FIELDS[kind]),
    flags: { type: "array", items: { type: "string" } },
  },
  required: ["fields", "flags"],
  additionalProperties: false,
});

const TIDY_SYSTEM = `You tidy training plans written by water polo coaches at Aegir, a youth and adult water polo club in Singapore. Coaches type quickly on their phones before a session.

For each field, rewrite the coach's text into short, plain, consistent wording that another coach could run from. Rules:
- Keep the coach's meaning, drills, numbers and order. Do not add drills, players, or details they did not write.
- Fix spelling and grammar. Use short phrases or one sentence, not paragraphs. Use British spelling.
- Write drill steps as "Drill name: what happens" where that fits.
- A field the coach left empty stays an empty string.
- Never include children's names; write "a player" instead if one appears.

Then list problems in "flags", each a short sentence a coach can act on. Flag: an empty goal; a goal that is not one clear sentence; a theme that doesn't match the month's themes when those are given; blocks whose minutes don't add up to the planned session length; a block with minutes but no plan; anything unsafe for children in the water. Leave "flags" empty if nothing needs fixing.`;

export interface TidyResult { fields: Record<string, string>; flags: string[]; model: string }

export async function tidyPlan(kind: TidyKind, input: Record<string, unknown>, context: Record<string, unknown>): Promise<TidyResult | null> {
  const c = ai();
  if (!c) return null;
  const fields = Object.fromEntries(TEXT_FIELDS[kind].map((f) => [f, String(input[f] ?? "").slice(0, 2000)]));
  const response = await c.messages.create({
    model: TIDY_MODEL,
    max_tokens: 4000,
    output_config: { effort: "low", format: { type: "json_schema", schema: tidySchema(kind) } },
    system: TIDY_SYSTEM,
    messages: [{
      role: "user",
      content: `Entry type: ${kind === "session" ? "session plan" : "month goal"}\n\nContext:\n${JSON.stringify(context)}\n\nCoach's entry:\n${JSON.stringify(fields)}`,
    }],
  });
  if (response.stop_reason === "refusal") throw new Error("The AI model declined this entry.");
  if (response.stop_reason === "max_tokens") throw new Error("The AI reply was cut off.");
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("The AI model returned nothing.");
  const parsed = JSON.parse(text.text) as { fields: Record<string, unknown>; flags: unknown };
  const out: Record<string, string> = {};
  for (const f of TEXT_FIELDS[kind]) out[f] = typeof parsed.fields?.[f] === "string" ? (parsed.fields[f] as string) : fields[f];
  const flags = Array.isArray(parsed.flags) ? parsed.flags.filter((x): x is string => typeof x === "string").slice(0, 10) : [];
  return { fields: out, flags, model: response.model };
}

// Adds checks that don't need a model, so coaches see them even without an API key.
export function basicFlags(kind: TidyKind, input: Record<string, unknown>): string[] {
  const flags: string[] = [];
  if (!String(input.goal ?? "").trim()) flags.push("Add a goal: one sentence on what players should be able to do.");
  if (kind === "session") {
    const total = SESSION_BLOCKS.reduce((n, b) => n + (Number(input[`${b}_min`]) || 0), 0);
    if (total !== 75) flags.push(`The blocks add up to ${total} minutes; the template plans 75.`);
    for (const b of SESSION_BLOCKS)
      if ((Number(input[`${b}_min`]) || 0) > 0 && !String(input[b] ?? "").trim()) flags.push(`${BLOCK_NAMES[b]} has minutes but no plan.`);
  } else {
    if (!["measure_1", "measure_2", "measure_3"].every((m) => String(input[m] ?? "").trim())) flags.push("Fill in all 3 ways you'll know the goal was reached.");
    if (!["wk1_theme", "wk2_theme", "wk3_theme", "wk4_theme"].every((m) => String(input[m] ?? "").trim())) flags.push("Give each of the 4 weeks a theme.");
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Monthly report
// ---------------------------------------------------------------------------
const REPORT_SCHEMA = {
  type: "object",
  properties: {
    management_report: { type: "string" },
    parent_summary: { type: "string" },
  },
  required: ["management_report", "parent_summary"],
  additionalProperties: false,
};

const REPORT_SYSTEM = `You write the monthly training report for one age group at Aegir, a water polo club in Singapore. You get the month's goal (with 3 ways the coaches said they'd know it was reached and 4 weekly themes, week 4 being the checkpoint), each session plan, the coach's "how it went" note where there is one, and attendance counts.

Write two drafts. A person at the club checks and edits both before anything is shared, so state only what the data supports, and say plainly where data is missing (for example sessions with no plan or no note).

1. management_report, for the club's managers. Plain text with short headed sections:
   Goal and result: the goal, then for each of the 3 measures whether the plans and notes show progress (yes, partly, no evidence).
   What was covered: sessions per weekly theme, and any session off-theme.
   Attendance: sessions held, average turnout against players in the group, highest and lowest.
   Gaps: missing plans, missing notes, blocks often skipped, minutes not adding up.
   Next month: 2 or 3 suggestions that follow from the gaps.
   Keep it under 350 words. Use "- " for list lines. No Markdown headings or bold.

2. parent_summary, for parents of players in the group. Warm and short (80 to 140 words), plain text, no jargon, no figures about individual children, no criticism of players or coaches. Say what the group worked on, one or two things they got better at, and what's next month. Write as the club ("we").

Never name a child, even if a name appears in the notes.`;

export interface ReportResult { management_report: string; parent_summary: string; model: string }

export async function writeReport(data: unknown): Promise<ReportResult | null> {
  const c = ai();
  if (!c) return null;
  const response = await c.beta.messages.create({
    model: REPORT_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: { type: "json_schema", schema: REPORT_SCHEMA } },
    system: REPORT_SYSTEM,
    messages: [{ role: "user", content: `Data for this month:\n${JSON.stringify(data)}` }],
  });
  if (response.stop_reason === "refusal") throw new Error("The AI model declined to write this report.");
  if (response.stop_reason === "max_tokens") throw new Error("The AI reply was cut off.");
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("The AI model returned nothing.");
  const parsed = JSON.parse(text.text) as Partial<ReportResult>;
  return {
    management_report: String(parsed.management_report ?? ""),
    parent_summary: String(parsed.parent_summary ?? ""),
    model: response.model,
  };
}

// Replaces any player's name in free text with "a player", so names never reach the model.
export function stripNames<T>(value: T, names: string[]): T {
  const list = names.map((n) => n.trim()).filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
  if (!list.length) return value;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Full names, then each first name of 3+ letters on its own.
  const parts = new Set<string>(list);
  for (const n of list) for (const w of n.split(/\s+/)) if (w.length >= 3) parts.add(w);
  const re = new RegExp(`\\b(${[...parts].sort((a, b) => b.length - a.length).map(esc).join("|")})\\b`, "gi");
  const walk = (v: unknown): unknown =>
    typeof v === "string" ? v.replace(re, "a player")
    : Array.isArray(v) ? v.map(walk)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    : v;
  return walk(value) as T;
}
