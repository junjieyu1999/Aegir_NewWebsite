import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC } from "~/lib/supabasePublic";

// Adds a staff login, or sets a new temporary password for one (management only).
// Either way the person is asked to choose their own password the next time they sign in. Making a Supabase login needs the service-role key,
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
  if (Number(level) < 2) return json(403, { error: "Only management can add logins or reset passwords." });

  // 2. Check the request.
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return json(400, { error: "Bad request." });
  }
  const username = String(b.username ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  const reset = b.action === "reset";
  const newLevel = Number(b.level);
  // Usernames are the part before @aegir-staff.com; older logins may be full email addresses.
  if (!/^[a-z0-9._-]{2,40}$/.test(username) && !(reset && /^[^\s@]+@[^\s@]+$/.test(username)))
    return json(400, { error: "Usernames use 2 to 40 letters, numbers, dots, dashes or underscores." });
  if (password.length < 10 || password.length > 72) return json(400, { error: "Use a password of 10 to 72 characters." });
  if (!reset && newLevel !== 1 && newLevel !== 2) return json(400, { error: "Level must be 1 (coach) or 2 (management)." });
  const email = username.includes("@") ? username : `${username}@${DOMAIN}`;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // 3a. Reset: find the login and give it the temporary password.
  if (reset) {
    let user: { id: string; user_metadata?: Record<string, unknown> } | undefined;
    for (let page = 1; page <= 20 && !user; page++) {
      const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (listErr) {
        console.error("staff: listUsers failed:", listErr.message);
        return json(500, { error: "Could not look up the login." });
      }
      user = list.users.find((u) => (u.email || "").toLowerCase() === email);
      if (list.users.length < 200) break;
    }
    if (!user) return json(404, { error: `There is no login called ${username}.` });
    const { error: updErr } = await admin.auth.admin.updateUserById(user.id, {
      password, user_metadata: { ...(user.user_metadata || {}), must_change_password: true } });
    if (updErr) {
      console.error("staff: password reset failed:", updErr.message);
      return json(400, { error: "Could not set the password: " + updErr.message });
    }
    return json(200, { ok: true, reset: true });
  }

  // 3b. Make the login, then give it its level.
  let existed = false;
  const { error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true,
    user_metadata: { must_change_password: true } });
  if (createErr) {
    if ((createErr as { code?: string }).code === "email_exists" || /already/i.test(createErr.message)) existed = true;
    else {
      console.error("staff: createUser failed:", createErr.message);
      return json(400, { error: "Could not make the login: " + createErr.message });
    }
  }
  // The level is set as the signed-in manager through admin_set_staff() (roles.sql), not by writing the
  // staff table with the service key: newer Supabase projects don't give the service key table access.
  const { error: staffErr } = await asCaller.rpc("admin_set_staff", { p_email: email, p_level: newLevel });
  if (staffErr) {
    console.error("staff: staff upsert failed:", staffErr.message);
    return json(500, { error: "The login was made, but giving it a level failed: " + staffErr.message });
  }
  return json(200, { ok: true, existed });
};
