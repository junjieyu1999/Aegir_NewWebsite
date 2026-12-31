// Shared helpers for all pages.
const CFG = window.CONFIG || {};
const configured = CFG.SUPABASE_URL && !CFG.SUPABASE_URL.startsWith("YOUR_") &&
                   CFG.SUPABASE_ANON_KEY && !CFG.SUPABASE_ANON_KEY.startsWith("YOUR_");
const sb = configured ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;

const $ = (sel, root = document) => root.querySelector(sel);

// el("div", {class:"x", onclick: fn}, "text", childNode, ...)
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, "");
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
}

function sgToday() { return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" }); }
function sgWeekday(d = new Date()) { return d.toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Singapore" }); }
function fmtTime(iso) { return new Date(iso).toLocaleTimeString("en-SG", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Singapore" }); }

// Staff levels: 1 = coach, 2 = management. Pages ask for a minimum level ("coach" = 1, "manager" = 2).
// This only decides what the page draws. The real lock is in the database: every function a page
// calls checks the caller's level again (supabase/roles.sql), so a coach login gets no management data
// even if someone opens a management page directly.
const LEVEL = { coach: 1, manager: 2 };
const LEVEL_NAME = { 1: "Coach", 2: "Management" };

async function myLevel() {
  const { data, error } = await sb.rpc("my_level");
  if (!error) return Number(data) || 0;
  // Before supabase/roles.sql is run, fall back to the old text roles.
  const { data: role } = await sb.rpc("my_role");
  return role === "manager" ? 2 : role === "coach" ? 1 : 0;
}

// Calls onReady(level, email) once allowed in.
async function startStaffPage(need, onReady) {
  const app = $("#app");
  const needLevel = typeof need === "number" ? need : (LEVEL[need] || 2);
  if (!sb) { app.replaceChildren(el("div", { class: "card" }, "Setup needed: open config.js and add your Supabase URL and anon key.")); return; }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { showLogin(app); return; }
  const level = await myLevel();
  const who = $("#who");
  if (who) who.replaceChildren(`${session.user.email.split("@")[0]} (${LEVEL_NAME[level] || "no access"}) · `,
    el("a", { href: "#", onclick: (e) => { e.preventDefault(); showPasswordForm(app, session.user, false); } }, "change password"), " · ",
    el("a", { href: "#", onclick: (e) => { e.preventDefault(); signOut(); } }, "sign out"));
  // A login made or reset by management starts with a temporary password: choose a new one first.
  if (level && session.user.user_metadata && session.user.user_metadata.must_change_password) {
    showNav(level);
    showPasswordForm(app, session.user, true);
    return;
  }
  if (level < needLevel) {
    app.replaceChildren(el("div", { class: "card" },
      el("p", {}, level ? "This page is for management only." : `${session.user.email.split("@")[0]} is not allowed on the staff pages.`),
      el("p", { class: "muted" }, level ? "Your login is a coach login." : "Ask the club admin to approve your account."),
      level ? el("p", {}, el("a", { href: "/attendance/" }, "Go to the coach pages →")) : null,
      el("button", { onclick: signOut }, "Sign out")));
    showNav(level);
    return;
  }
  showNav(level);
  onReady(level, session.user.email);
}

// Shows the staff tabs this level may use and hides the rest.
function showNav(level) {
  const nav = document.getElementById("staffnav");
  if (!nav || !level) return;
  nav.querySelectorAll("[data-level]").forEach((a) => { a.hidden = Number(a.dataset.level) > level; });
  nav.querySelectorAll("[data-group]").forEach((g) => { g.hidden = ![...g.querySelectorAll("a")].some((a) => !a.hidden); });
  nav.hidden = false;
}

// Downloads rows (array of objects) as a CSV file.
function downloadCsv(name, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  // A leading ' stops spreadsheet apps treating typed-in text as a formula.
  const cell = (v) => { let t = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
  const a = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: name });
  document.body.append(a); a.click(); a.remove();
}

function showLogin(app) {
  const email = el("input", { type: "text", placeholder: "Username", autocomplete: "username", autocapitalize: "none", required: true });
  const pass = el("input", { type: "password", placeholder: "Password", autocomplete: "current-password", required: true });
  const msg = el("div");
  const btn = el("button", { class: "primary" }, "Sign in");
  const go = async () => {
    const user = email.value.trim().toLowerCase();
    if (!user || !pass.value) { msg.replaceChildren(el("div", { class: "msg err" }, "Enter your username and password.")); return; }
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: user.includes("@") ? user : user + "@aegir-staff.com", password: pass.value });
    btn.disabled = false;
    if (error) { msg.replaceChildren(el("div", { class: "msg err" }, "Could not sign in: " + error.message)); return; }
    location.reload();
  };
  btn.addEventListener("click", go);
  pass.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  app.replaceChildren(el("div", { class: "card" },
    el("h2", {}, "Staff login"), el("p", { class: "muted" }, "Enter your club username and password."),
    el("div", { class: "row" }, email, pass, btn), msg));
}

// Change your own password. forced = the first sign-in with a temporary password from management,
// when the password was just typed. Otherwise the current password is checked first.
function showPasswordForm(app, user, forced) {
  const cur = el("input", { type: "password", autocomplete: "current-password", placeholder: "Current password" });
  const pw1 = el("input", { type: "password", autocomplete: "new-password", placeholder: "At least 10 characters" });
  const pw2 = el("input", { type: "password", autocomplete: "new-password", placeholder: "Type it again" });
  const msg = el("div");
  const btn = el("button", { class: "primary" }, "Save new password");
  const fail = (t) => { msg.replaceChildren(el("div", { class: "msg err" }, t)); btn.disabled = false; };
  btn.addEventListener("click", async () => {
    if (!forced && !cur.value) return fail("Type your current password.");
    if (pw1.value.length < 10) return fail("Use at least 10 characters.");
    if (pw1.value.length > 72) return fail("Use at most 72 characters.");
    if (pw1.value !== pw2.value) return fail("The two new passwords don't match.");
    if (!forced && pw1.value === cur.value) return fail("Choose a password different from your current one.");
    btn.disabled = true;
    if (!forced) {
      const { error } = await sb.auth.signInWithPassword({ email: user.email, password: cur.value });
      if (error) return fail("Your current password isn't right.");
    }
    const { error } = await sb.auth.updateUser({ password: pw1.value, data: { must_change_password: false } });
    if (error) return fail("Could not change it: " + error.message);
    app.replaceChildren(el("div", { class: "card" }, el("div", { class: "msg ok" }, "Your password is changed. Use it next time you sign in."),
      el("button", { class: "primary", onclick: () => location.reload() }, "Continue")));
  });
  const field = (label, input) => el("label", { class: "pwf" }, label, input);
  app.replaceChildren(el("div", { class: "card pwcard" },
    el("h2", {}, forced ? "Choose your own password" : "Change your password"),
    el("p", { class: "muted" }, forced ? "You signed in with a temporary password. Choose your own before you carry on. Don't share it with anyone." : "Your username stays the same."),
    forced ? null : field("Current password", cur), field("New password", pw1), field("New password again", pw2),
    el("div", { class: "row" }, btn, forced ? el("button", { onclick: signOut }, "Sign out") : el("button", { onclick: () => location.reload() }, "Cancel")), msg));
  (forced ? pw1 : cur).focus();
}

async function signOut() { await sb.auth.signOut(); location.reload(); }

// POSTs JSON to one of this site's staff API routes with the signed-in user's token.
// Returns { ok, status, data }.
// Posts JSON, or a FormData (for uploads), with the signed-in staff member's token.
async function staffPost(url, body) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return { ok: false, status: 401, data: { error: "Please sign in again." } };
  try {
    const form = typeof FormData !== "undefined" && body instanceof FormData;
    const res = await fetch(url, { method: "POST",
      headers: form ? { Authorization: "Bearer " + session.access_token }
                    : { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: form ? body : JSON.stringify(body) });
    let data = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: { error: "Could not reach the server." } };
  }
}

// Training groups, matching squad_ok() in supabase/roles.sql. U12 has two levels. Plain "U12" is
// kept for players not placed yet and for records from before the split, so it isn't offered for new entries.
const SQUADS = ["U12 Beginner", "U12 Intermediate", "U16", "U21", "Masters"];
const OLD_U12 = "U12";
const squadLabel = (s) => (s === OLD_U12 ? "U12 (not placed yet)" : s);
// Week of the month, as the database counts it: days 1-7 = 1 … 22 onwards = 4 (checkpoint).
function planWeek(isoDate) { return Math.min(4, Math.floor((Number(isoDate.slice(8, 10)) - 1) / 7) + 1); }
function monthStart(iso) { return iso.slice(0, 7) + "-01"; }
