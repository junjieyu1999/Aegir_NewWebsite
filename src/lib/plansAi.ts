import OpenAI, { toFile } from "openai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC } from "~/lib/supabasePublic";

// AI help for coach check-ins, month goals and (optional) session plans:
//   tidyPlan()  – a fast model rewrites one coach entry into short, consistent wording and flags gaps.
//                 For a check-in it sorts what the coach typed into a win, a concern and other notes.
//   writeReport() – a stronger model writes the monthly report drafts (management, coaches, parents).
// Both use the OpenAI Responses API with a strict JSON schema, and return null when OPENAI_API_KEY
// isn't set, so the pages keep working without AI. Requests are sent with store: false.

export const env = (k: string) => process.env[k] ?? (import.meta.env as Record<string, string | undefined>)[k];
export const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

// Fast, low-cost model for tidying one entry; stronger model for the monthly report.
// Either can be changed without a code change by setting OPENAI_TIDY_MODEL / OPENAI_REPORT_MODEL.
export const TIDY_MODEL = () => env("OPENAI_TIDY_MODEL") || "gpt-6-luna";
export const REPORT_MODEL = () => env("OPENAI_REPORT_MODEL") || "gpt-6.2-sol";
export const TRANSCRIBE_MODEL = () => env("OPENAI_TRANSCRIBE_MODEL") || "gpt-transcribe";

let client: OpenAI | null | undefined;
export function ai(): OpenAI | null {
  if (client !== undefined) return client;
  const apiKey = env("OPENAI_API_KEY");
  client = apiKey ? new OpenAI({ apiKey, timeout: 55_000, maxRetries: 1 }) : null;
  return client;
}
export function setAiForTests(c: OpenAI | null | undefined) { client = c; }

// One structured-output call. Throws a plain Error with a short reason when the answer can't be used.
async function askJson(c: OpenAI, opts: {
  model: string; effort: "low" | "medium"; system: string; input: string; name: string; schema: Record<string, unknown>; maxTokens: number;
}): Promise<{ data: Record<string, unknown>; model: string }> {
  const response = await c.responses.create({
    model: opts.model,
    instructions: opts.system,
    input: opts.input,
    reasoning: { effort: opts.effort },
    max_output_tokens: opts.maxTokens,
    store: false,
    text: { format: { type: "json_schema", name: opts.name, schema: opts.schema, strict: true } },
  });
  if (response.status === "incomplete") {
    const why = response.incomplete_details?.reason;
    throw new Error(why === "content_filter" ? "The AI model declined this entry." : "The AI reply was cut off.");
  }
  for (const item of response.output ?? [])
    if (item.type === "message" && item.content.some((part) => part.type === "refusal")) throw new Error("The AI model declined this entry.");
  if (!response.output_text) throw new Error("The AI model returned nothing.");
  return { data: JSON.parse(response.output_text) as Record<string, unknown>, model: response.model };
}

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
export const SESSION_MINUTES = 120;
// What the coach sends in, and what comes back tidied.
const TEXT_FIELDS = {
  session: ["theme", "goal", ...SESSION_BLOCKS],
  month: ["goal", "measure_1", "measure_2", "measure_3", "wk1_theme", "wk2_theme", "wk3_theme", "wk4_theme"],
  checkin: ["text"],
} as const;
const OUT_FIELDS: Record<TidyKind, readonly string[]> = {
  session: TEXT_FIELDS.session,
  month: TEXT_FIELDS.month,
  checkin: ["win", "concern", "notes"],
};
export type TidyKind = keyof typeof TEXT_FIELDS;
export const TIDY_KINDS = Object.keys(TEXT_FIELDS) as TidyKind[];

const objectSchema = (props: readonly string[]) => ({
  type: "object",
  properties: Object.fromEntries(props.map((p) => [p, { type: "string" }])),
  required: [...props],
  additionalProperties: false,
});
const tidySchema = (kind: TidyKind) => ({
  type: "object",
  properties: {
    fields: objectSchema(OUT_FIELDS[kind]),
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

const CHECKIN_SYSTEM = `You tidy quick after-session check-ins from water polo coaches at Aegir, a youth and adult water polo club in Singapore. Coaches type or dictate a few lines on their phones straight after training, so expect typos, run-on sentences and speech-to-text mistakes.

Sort what the coach said into three fields:
- win: the main thing that went well, as one short sentence. Empty string if they didn't mention one.
- concern: the main thing that worried them or needs work, as one short sentence. Empty string if none.
- notes: anything else worth keeping (what they covered, ideas for next time), at most two short sentences. Empty string if nothing else.
Keep the coach's meaning. Do not invent anything, do not judge the coach, and use British spelling. Never include children's names; write "a player" instead if one appears.

In "flags", list only things the coach may want to fix before saving, each a short friendly sentence: a likely speech-to-text mistake you weren't sure how to read, or anything that sounds unsafe for a child in the water (so management can follow up). Usually "flags" is empty.`;

export interface TidyResult { fields: Record<string, string>; flags: string[]; model: string }

export async function tidyPlan(kind: TidyKind, input: Record<string, unknown>, context: Record<string, unknown>): Promise<TidyResult | null> {
  const c = ai();
  if (!c) return null;
  const fields = Object.fromEntries(TEXT_FIELDS[kind].map((f) => [f, String(input[f] ?? "").slice(0, 2000)]));
  const label = kind === "session" ? "session plan" : kind === "month" ? "month goal" : "after-session check-in";
  const { data, model } = await askJson(c, {
    model: TIDY_MODEL(), effort: "low", maxTokens: 4000, name: "tidied_entry", schema: tidySchema(kind),
    system: kind === "checkin" ? CHECKIN_SYSTEM : TIDY_SYSTEM,
    input: `Entry type: ${label}\n\nContext:\n${JSON.stringify(context)}\n\nCoach's entry:\n${JSON.stringify(fields)}`,
  });
  const parsed = data as { fields: Record<string, unknown>; flags: unknown };
  const out: Record<string, string> = {};
  for (const f of OUT_FIELDS[kind]) out[f] = typeof parsed.fields?.[f] === "string" ? (parsed.fields[f] as string) : (fields[f] ?? "");
  const flags = Array.isArray(parsed.flags) ? parsed.flags.filter((x): x is string => typeof x === "string").slice(0, 10) : [];
  return { fields: out, flags, model };
}

// Adds checks that don't need a model, so coaches see them even without an API key.
export function basicFlags(kind: TidyKind, input: Record<string, unknown>): string[] {
  const flags: string[] = [];
  if (kind === "checkin") {
    const r = Number(input.rating);
    if (!(Number.isInteger(r) && r >= 1 && r <= 5)) flags.push("Pick how the session went, from 1 to 5.");
    if (!String(input.text ?? "").trim()) flags.push("Add a line on what went well or what needs work.");
    return flags;
  }
  if (!String(input.goal ?? "").trim()) flags.push("Add a goal: one sentence on what players should be able to do.");
  if (kind === "session") {
    const total = SESSION_BLOCKS.reduce((n, b) => n + (Number(input[`${b}_min`]) || 0), 0);
    if (total !== SESSION_MINUTES) flags.push(`The blocks add up to ${total} minutes; a session is ${SESSION_MINUTES}.`);
    for (const b of SESSION_BLOCKS)
      if ((Number(input[`${b}_min`]) || 0) > 0 && !String(input[b] ?? "").trim()) flags.push(`${BLOCK_NAMES[b]} has minutes but no plan.`);
  } else {
    if (!["measure_1", "measure_2", "measure_3"].every((m) => String(input[m] ?? "").trim())) flags.push("Fill in all 3 ways you'll know the goal was reached.");
    if (!["wk1_theme", "wk2_theme", "wk3_theme", "wk4_theme"].every((m) => String(input[m] ?? "").trim())) flags.push("Give each of the 4 weeks a theme.");
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Voice notes
// ---------------------------------------------------------------------------
// The recording is passed straight to OpenAI's speech-to-text and never saved; only the text comes back.
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit (about 3 minutes)
const AUDIO_TYPES: Record<string, string> = {
  "audio/webm": "webm", "video/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "video/mp4": "mp4",
  "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/aac": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
};
export const audioExt = (type: string) => AUDIO_TYPES[type.split(";")[0].trim().toLowerCase()] ?? null;
// Words coaches use that a general model might mishear.
const POLO_WORDS = ["water polo", "eggbeater", "dry pass", "wet pass", "hole set", "centre forward", "counterattack",
  "man-up", "man-down", "6 on 5", "press defence", "zone", "drive", "shot clock", "goalie", "U12", "U16", "U21", "Masters"];

export async function transcribe(audio: Blob): Promise<string | null> {
  const c = ai();
  if (!c) return null;
  const type = audio.type || "audio/webm";
  const file = await toFile(audio, `voice-note.${audioExt(type) ?? "webm"}`, { type });
  const r = await c.audio.transcriptions.create({
    file, model: TRANSCRIBE_MODEL(), response_format: "json",
    languages: ["en", "zh"], keywords: POLO_WORDS,
  });
  return String(r.text ?? "").trim();
}

// ---------------------------------------------------------------------------
// Monthly report
// ---------------------------------------------------------------------------
const REPORT_SCHEMA = {
  type: "object",
  properties: {
    management_report: { type: "string" },
    coach_summary: { type: "string" },
    parent_summary: { type: "string" },
  },
  required: ["management_report", "coach_summary", "parent_summary"],
  additionalProperties: false,
};

const REPORT_SYSTEM = `You are an expert at writing monthly training reports for water polo coaches at Aegir, a youth and adult water polo club in Singapore. Sessions are 120 minutes.

You get:
- goal: the month goal the group's coaches set for themselves, with 3 ways they said they'd know it was reached and 4 weekly themes (week 4 is the checkpoint). It may be missing.
- checkins: the coaches' quick notes after each session: the theme, how it went from 1 (rough) to 5 (great), one win, one concern and any notes. This is the main source.
- plans: full session plans. These are optional, so most sessions won't have one, and that is normal, not a gap.
- attendance: club sessions in the month and, for each, how many players of this group came (came), how many came from all groups (came_all_groups) and whether a roll call was taken at all (roll_call_taken), plus players_in_group and players_without_group.
  Attendance only counts toward a group once a player has been given that group. If players_in_group is 0, don't report turnout or list sessions: say in one line that attendance can't be shown for this group yet because no players have been put in it on the Players page, and mention players_without_group if it is above 0. Leave sessions with roll_call_taken false out of averages and say how many had no roll call.

Write three drafts. A manager at the club checks and edits all three before anything is shared, so state only what the data supports, and say plainly where data is thin.

1. management_report, for the club's managers. Plain text with short headed sections:
   Goal and progress: the goal, then for each of the 3 measures whether the check-ins show progress (yes, partly, no evidence yet).
   How sessions went: number of check-ins, the average rating and how it moved over the month, themes covered per week.
   Wins: the 2 or 3 wins that came up most.
   Concerns: recurring concerns, and any safety concern in full.
   Attendance: sessions with a roll call, average turnout against players in the group, highest and lowest (or the one line above when the group has no players yet).
   Support to offer: 2 or 3 ways management could help the coaches next month (equipment, pool time, an extra coach, a workshop). Frame these as help, never as criticism of a coach.
   Keep it under 350 words. Use "- " for list lines. No Markdown headings or bold.

2. coach_summary, for the group's coaches to read themselves. Warm, short (80 to 150 words), plain text, written as the club ("we") to the coaches ("you"). Thank them, reflect back what went well in their own check-ins, name the pattern in their concerns and what support the club will look into, and end with one open question for next month's goal. Never rate, rank or compare coaches, and don't mention missing check-ins.

3. parent_summary, for parents of players in the group. Warm and short (150 to 300 words), plain text, no jargon, no figures about individual children, no criticism of players or coaches, and nothing from the concerns. Say what the group worked on, one or two things they got better at, and what's next month. Write as the club ("we").

Never name a child or a coach, even if a name appears in the notes.`;

export interface ReportResult { management_report: string; coach_summary: string; parent_summary: string; model: string }

export async function writeReport(data: unknown): Promise<ReportResult | null> {
  const c = ai();
  if (!c) return null;
  const { data: parsed, model } = await askJson(c, {
    model: REPORT_MODEL(), effort: "medium", maxTokens: 16000, name: "monthly_report", schema: REPORT_SCHEMA,
    system: REPORT_SYSTEM, input: `Data for this month:\n${JSON.stringify(data)}`,
  });
  return {
    management_report: String(parsed.management_report ?? ""),
    coach_summary: String(parsed.coach_summary ?? ""),
    parent_summary: String(parsed.parent_summary ?? ""),
    model,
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
