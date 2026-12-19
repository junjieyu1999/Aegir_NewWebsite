import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { upcomingTrialDates } from "~/lib/trialDates";
import { afterSignup } from "~/lib/notify";

// Runs on Vercel as a serverless function; every other page is static.
export const prerender = false;

const env = (k: string) => process.env[k] ?? (import.meta.env as Record<string, string | undefined>)[k];
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const SWIM = ["not-yet", "learning", "comfortable", "strong"];
// Every trial is at Bishan, so the form no longer asks; the column stays for older rows.
const TRIAL_POOL = "bishan";
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z][a-z0-9-]+$/i;

const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const normalisePhone = (v: string) => {
  let s = v.replace(/[\s\-()]/g, "");
  if (/^[3689]\d{7}$/.test(s)) s = "+65" + s;
  if (/^65\d{8}$/.test(s)) s = "+" + s;
  return s;
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return json(400, { error: "bad_request" });
  }

  // Spam: honeypot filled, or form submitted impossibly fast (< 3s after render).
  if (clean(b.website, 200)) return json(200, { ok: true }); // pretend success
  const t = Number(b.t);
  if (!t || Date.now() - t < 3000) return json(400, { error: "too_fast" });

  // Optional Cloudflare Turnstile
  const secret = env("TURNSTILE_SECRET_KEY");
  if (secret) {
    const token = clean(b["cf-turnstile-response"], 2048);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: clientAddress ?? "" }),
    });
    const v = (await r.json()) as { success?: boolean };
    if (!v.success) return json(400, { error: "captcha" });
  }

  // Validate (mirrors the CHECK constraints on public.trial_leads)
  const trial = upcomingTrialDates(8).find((x) => x.date === b.trial_date) ?? null;
  const row = {
    parent_name: clean(b.parent_name, 80),
    whatsapp: normalisePhone(clean(b.whatsapp, 30)),
    child_name: clean(b.child_name, 80),
    child_age: Number.parseInt(String(b.child_age), 10),
    swim_ability: clean(b.swim_ability, 20),
    email: clean(b.email, 254).toLowerCase(),
    preferred_pool: TRIAL_POOL,
    // A real upcoming trial date, or null when the parent picked "none of these suit me".
    trial_date: trial ? trial.date : null,
    lang: b.lang === "zh" ? "zh" : "en",
    source_page: clean(b.source_page, 200) || null,
    consent: b.consent === true || b.consent === "true",
  };
  const errors: string[] = [];
  if (!row.parent_name) errors.push("parent_name");
  if (!/^\+[0-9]{8,15}$/.test(row.whatsapp)) errors.push("whatsapp");
  if (!row.child_name) errors.push("child_name");
  if (!Number.isInteger(row.child_age) || row.child_age < 8 || row.child_age > 16) errors.push("child_age");
  if (!SWIM.includes(row.swim_ability)) errors.push("swim_ability");
  if (!EMAIL_RE.test(row.email)) errors.push("email");
  if (row.trial_date === null && b.trial_date !== "other") errors.push("trial_date");
  if (!row.consent) errors.push("consent");
  if (errors.length) return json(400, { error: "invalid", fields: errors });

  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    console.error("Supabase env vars missing");
    return json(500, { error: "server_config" });
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.from("trial_leads").insert(row).select("id").single();
  if (error) {
    console.error("trial_leads insert failed:", error.message);
    return json(500, { error: "save_failed" });
  }

  // Emails and the calendar event. The sign-up is already saved, so these never fail the request.
  // Awaited because Vercel may stop the function once the response is sent.
  const id = String(data?.id ?? crypto.randomUUID());
  const sent = await afterSignup(env, { ...row, lang: row.lang as "en" | "zh" }, trial, id);
  return json(200, { ok: true, emailed: sent.parent_email === "sent" });
};
