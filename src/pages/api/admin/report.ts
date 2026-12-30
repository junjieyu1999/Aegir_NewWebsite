import type { APIRoute } from "astro";
import OpenAI from "openai";
import { ai, caller, json, stripNames, writeReport } from "~/lib/plansAi";

// Writes the monthly report drafts for one group (management only) and saves them as drafts.
// The model gets the month goal, coach check-ins, any session plans and attendance counts, with player names removed.
export const prerender = false;

// Matches squad_ok() in supabase/roles.sql. Plain "U12" is for months before the split.
const SQUADS = ["U12 Beginner", "U12 Intermediate", "U12", "U16", "U21", "Masters"];

export const POST: APIRoute = async ({ request }) => {
  const who = await caller(request, 2);
  if (who instanceof Response) return who;
  if (!ai()) return json(503, { error: "AI reports are off: add OPENAI_API_KEY to the server's environment variables." });

  let b: { month?: string; squad?: string };
  try { b = await request.json(); } catch { return json(400, { error: "Bad request." }); }
  const month = /^\d{4}-\d{2}$/.test(String(b.month)) ? `${b.month}-01` : null;
  const squad = SQUADS.includes(String(b.squad)) ? String(b.squad) : null;
  if (!month || !squad) return json(400, { error: "Pick a month and a group." });

  const [{ data, error }, { data: names, error: namesErr }] = await Promise.all([
    who.sb.rpc("admin_report_data", { p_month: month, p_squad: squad }),
    who.sb.rpc("admin_player_names"),
  ]);
  if (error || namesErr) {
    console.error("admin/report data:", error?.message || namesErr?.message);
    return json(500, { error: "Could not read the month's data. Has supabase/plans.sql been run?" });
  }
  // Coach names stay out of what goes to the AI model.
  const { report: _old, coaches: _coaches, ...input } = data as Record<string, unknown>;
  const plans = (input.plans as unknown[]) ?? [];
  const checkins = (input.checkins as unknown[]) ?? [];
  if (!input.goal && !plans.length && !checkins.length)
    return json(400, { error: `No month goal or check-ins for ${squad} in that month yet.` });
  const safe = stripNames(input, (names as string[]) ?? []);

  let r;
  try {
    r = await writeReport(safe);
  } catch (e) {
    console.error("admin/report:", e);
    const msg = e instanceof OpenAI.RateLimitError ? "The AI service is busy; try again in a minute."
      : e instanceof OpenAI.APIError ? `AI service error ${e.status ?? ""}`.trim()
      : e instanceof Error ? e.message : "The report could not be written.";
    return json(502, { error: msg });
  }
  if (!r) return json(503, { error: "AI reports are off." });

  const stats = { checkins: checkins.length, plans: plans.length, attendance: input.attendance, generated_at: new Date().toISOString() };
  const { error: saveErr } = await who.sb.rpc("admin_save_report", {
    p_month: month, p_squad: squad, p_management: r.management_report, p_coaches: r.coach_summary, p_parents: r.parent_summary,
    p_stats: stats, p_model: r.model, p_status: "draft",
  });
  if (saveErr) {
    console.error("admin/report save:", saveErr.message);
    return json(200, { ...r, saved: false, error: "The drafts were written but not saved: " + saveErr.message });
  }
  return json(200, { ...r, saved: true });
};
