import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC } from "~/lib/supabasePublic";

// Adds a staff login (management only). Making a Supabase login needs the service-role key,
// so this runs on the server. The caller must send their own session token, and the database
// itself (my_level) decides whether that caller is level 2.
export const prerender = false;

const env = (k: string) => process.env[k] ?? (import.meta.env as Record<string, string | undefined>)[k];
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const DOMAIN = "aegir-staff.com"; // the login page adds this to plain usernames

export const POST: APIRoute = async ({ request }) => {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { error: "Please sign in again." });

  const url = env("SUPABASE_URL") || SUPABASE_PUBLIC.url;
  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) {
    console.error("staff: SUPABASE_SERVICE_ROLE_KEY missing");
    return json(500, { error: "The server is missing its Supabase key." });
  }

  // 1. Who is asking, and are they level 2? Asked as the caller, so the database applies its own rule.
  const asCaller = createClient(url, SUPABASE_PUBLIC.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: level, error: levelErr } = await asCaller.rpc("my_level");
  if (levelErr) {
    console.error("staff: my_level failed:", levelErr.message);
    return json(levelErr.message.includes("JWT") ? 401 : 500, { error: levelErr.message.includes("JWT") ? "Please sign in again." : "Could not check your access. Has supabase/roles.sql been run?" });
  }
  if (Number(level) < 2) return json(403, { error: "Only management can add logins." });

  // 2. Check the request.
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return json(400, { error: "Bad request." });
  }
  const username = String(b.username ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  const newLevel = Number(b.level);
  if (!/^[a-z0-9._-]{2,40}$/.test(username)) return json(400, { error: "Usernames use 2 to 40 letters, numbers, dots, dashes or underscores." });
  if (password.length < 10 || password.length > 72) return json(400, { error: "Use a password of 10 to 72 characters." });
  if (newLevel !== 1 && newLevel !== 2) return json(400, { error: "Level must be 1 (coach) or 2 (management)." });
  const email = `${username}@${DOMAIN}`;

  // 3. Make the login, then give it its level.
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let existed = false;
  const { error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (createErr) {
    if ((createErr as { code?: string }).code === "email_exists" || /already/i.test(createErr.message)) existed = true;
    else {
      console.error("staff: createUser failed:", createErr.message);
      return json(400, { error: "Could not make the login: " + createErr.message });
    }
  }
  const { error: staffErr } = await admin.from("staff").upsert({ email, level: newLevel }, { onConflict: "email" });
  if (staffErr) {
    console.error("staff: staff upsert failed:", staffErr.message);
    return json(500, { error: "The login was made, but giving it a level failed: " + staffErr.message });
  }
  return json(200, { ok: true, existed });
};
