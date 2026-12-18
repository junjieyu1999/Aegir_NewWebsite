import type { APIRoute } from "astro";
import Anthropic from "@anthropic-ai/sdk";
import { ai, basicFlags, caller, json, tidyPlan, TIDY_KINDS, type TidyKind } from "~/lib/plansAi";

// Tidies a coach's check-in, month goal or session plan before it is saved (level 1 and up).
// Nothing is saved here: the page shows the tidied version and the coach confirms it.
export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const who = await caller(request, 1);
  if (who instanceof Response) return who;

  let b: { kind?: string; entry?: Record<string, unknown>; context?: Record<string, unknown> };
  try { b = await request.json(); } catch { return json(400, { error: "Bad request." }); }
  const kind = TIDY_KINDS.includes(b.kind as TidyKind) ? (b.kind as TidyKind) : null;
  if (!kind || !b.entry || typeof b.entry !== "object") return json(400, { error: "Bad request." });

  const flags = basicFlags(kind, b.entry);
  if (!ai()) return json(200, { ai: false, fields: null, flags, note: "AI tidy-up is off (no ANTHROPIC_API_KEY), so your text is saved as typed." });

  try {
    const r = await tidyPlan(kind, b.entry, b.context ?? {});
    const merged = [...flags, ...(r?.flags ?? []).filter((f) => !flags.includes(f))];
    return json(200, { ai: true, fields: r?.fields ?? null, flags: merged, model: r?.model });
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `AI service error ${e.status ?? ""}`.trim() : e instanceof Error ? e.message : "AI tidy-up failed";
    console.error("plans/tidy:", e);
    return json(200, { ai: false, fields: null, flags, note: `${msg}, so your text is saved as typed.` });
  }
};
