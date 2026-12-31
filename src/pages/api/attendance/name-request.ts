import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC } from "~/lib/supabasePublic";
import { notifyNameRequest } from "~/lib/notify";

// Requests from the player check-in page (/attendance/check-in/): "Can't find my name?" (kind "missing")
// and "My birth year is wrong" (kind "birth_year", with player_id).
// Saves the request with the public key through request_missing_name() or request_birth_year_fix()
// (supabase/name_requests.sql),
// which only works with the session's live QR token while check-in is open, then emails management.
// The request is saved even if the email can't be sent.
export const prerender = false;

const env = (k: string) => process.env[k] ?? (import.meta.env as Record<string, string | undefined>)[k];
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

type Result = { ok: boolean; id?: string; name?: string; squad?: string | null; session_date?: string; already?: boolean; message?: string; field?: string; on_list?: boolean };

export const POST: APIRoute = async ({ request }) => {
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return json(400, { ok: false, message: "Something went wrong. Please try again." });
  }

  // Spam: honeypot filled (pretend success), or sent faster than a person can type.
  if (clean(b.website, 200)) return json(200, { ok: true });
  const t = Number(b.t);
  if (!t || Date.now() - t < 1500) return json(400, { ok: false, message: "Please check your details and press Send again." });

  const birthYear = Number.parseInt(clean(b.birth_year, 4), 10);
  const args = {
    p_token: clean(b.token, 100),
    p_name: clean(b.name, 80),
    p_birth_year: Number.isInteger(birthYear) ? birthYear : null,
    p_squad: clean(b.squad, 40) || null,
    p_note: clean(b.note, 200) || null,
  };
  if (!args.p_token) return json(400, { ok: false, message: "Please scan the QR code your coach is showing." });

  const fix = b.kind === "birth_year";
  const playerId = clean(b.player_id, 40);
  if (fix && !/^[0-9a-f-]{36}$/i.test(playerId)) return json(400, { ok: false, message: "Please tell your coach." });

  const supabase = createClient(env("SUPABASE_URL") || SUPABASE_PUBLIC.url, SUPABASE_PUBLIC.anonKey, { auth: { persistSession: false } });
  const { data, error } = fix
    ? await supabase.rpc("request_birth_year_fix", { p_token: args.p_token, p_player_id: playerId, p_birth_year: args.p_birth_year, p_note: args.p_note })
    : await supabase.rpc("request_missing_name", args);
  if (error || !data) {
    console.error(fix ? "request_birth_year_fix failed:" : "request_missing_name failed:", error?.message);
    return json(500, { ok: false, message: "Could not send. Please tell your coach." });
  }
  const r = data as Result;
  if (!r.ok || r.already || !r.id) return json(200, r);

  let emailed = "skipped";
  try {
    emailed = await notifyNameRequest(env, { kind: fix ? "birth_year" : "missing", name: r.name!, birth_year: args.p_birth_year!, squad: r.squad ?? null, note: args.p_note, session_date: r.session_date ?? null }, r.id);
  } catch (e) {
    emailed = "failed";
    console.error("name request email failed:", e instanceof Error ? e.message : e);
  }
  return json(200, { ok: true, name: r.name, emailed: emailed === "sent" });
};
