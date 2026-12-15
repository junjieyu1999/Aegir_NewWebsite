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

// Login for coach / manager pages. Calls onReady(role, email) once allowed in.
async function startStaffPage(needRole, onReady) {
  const app = $("#app");
  if (!sb) { app.replaceChildren(el("div", { class: "card" }, "Setup needed: open config.js and add your Supabase URL and anon key.")); return; }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { showLogin(app); return; }
  const { data: role } = await sb.rpc("my_role");
  const allowed = role && (needRole !== "manager" || role === "manager");
  if (!allowed) {
    app.replaceChildren(el("div", { class: "card" },
      el("p", {}, `${session.user.email.split("@")[0]} is not allowed on this page.`),
      el("p", { class: "muted" }, "Ask the club admin to approve your account."),
      el("button", { onclick: async () => { await sb.auth.signOut(); location.reload(); } }, "Sign out")));
    return;
  }
  onReady(role, session.user.email);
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

async function signOut() { await sb.auth.signOut(); location.reload(); }
