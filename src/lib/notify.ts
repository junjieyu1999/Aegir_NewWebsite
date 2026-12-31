// What happens after a free-trial sign-up is saved:
//   1. the club gets an email with the sign-up details (Resend)
//   2. the parent gets a confirmation email with a calendar invite (.ics) attached (Resend)
//   3. the trial is added to the club's Google Calendar (service account)
// Each part runs only when its environment variables are set, and a failure is only logged:
// the sign-up is already saved, so the parent still sees the thank-you page.
import { createSign } from "node:crypto";
import { SITE, pools } from "~/data/site";
import type { TrialDate } from "~/lib/trialDates";
import { formatTrialDate, formatTimeRange } from "~/lib/trialDates";

type Env = (k: string) => string | undefined;

export type Lead = {
  parent_name: string;
  email: string;
  whatsapp: string;
  child_name: string;
  child_age: number;
  swim_ability: string;
  lang: "en" | "zh";
  source_page: string | null;
};

const SWIM_EN: Record<string, string> = { "not-yet": "Not yet swimming", learning: "Learning to swim", comfortable: "Comfortable in water", strong: "Strong swimmer" };

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// ---------------------------------------------------------------------------
// Times. Trial times are Singapore time (UTC+8, no daylight saving).
// ---------------------------------------------------------------------------
const pad = (n: number) => String(n).padStart(2, "0");

/** "2027-01-12" + "19:00" (Singapore) -> Date */
export function sgTime(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00+08:00`);
}

/** Date -> "20270112T110000Z" (iCalendar / Google Calendar link format) */
export function icsUtc(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

const poolOf = (slug: string) => pools.find((p) => p.slug === slug) ?? pools[0];
export const poolAddress = (slug: string) => {
  const p = poolOf(slug);
  return `${p.name}, ${p.street}, Singapore ${p.postal}`;
};

// ---------------------------------------------------------------------------
// Calendar invite (.ics) and "Add to Google Calendar" link
// ---------------------------------------------------------------------------
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (c) => "\\" + c);

/** Lines longer than 75 octets must be folded (RFC 5545). */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
};

export function trialTitle(lead: Lead, lang = lead.lang) {
  return lang === "zh" ? `Aegir 水球免费体验课（${lead.child_name}）` : `Aegir free water polo trial (${lead.child_name})`;
}

export function trialDetails(lang: "en" | "zh") {
  return lang === "zh"
    ? `1 小时免费体验：游泳、控球和基本球感。\n请带泳衣或泳裤、泳镜。\n有问题请 WhatsApp ${SITE.phone}。`
    : `1-hour free trial: swimming, ball skills and general ball sense.\nBring swimwear and goggles.\nQuestions? WhatsApp ${SITE.phone}.`;
}

export function buildIcs(lead: Lead, trial: TrialDate, uid: string, now = new Date()): string {
  const start = sgTime(trial.date, trial.start);
  const end = sgTime(trial.date, trial.end);
  const host = new URL(SITE.url).hostname;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Aegir Water Polo Club//Free trial//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}@${host}`,
    `DTSTAMP:${icsUtc(now)}`,
    `DTSTART:${icsUtc(start)}`,
    `DTEND:${icsUtc(end)}`,
    `SUMMARY:${icsText(trialTitle(lead))}`,
    `LOCATION:${icsText(poolAddress(trial.poolSlug))}`,
    `DESCRIPTION:${icsText(trialDetails(lead.lang))}`,
    `URL:${SITE.url}/free-trial/`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(trialTitle(lead))}`,
    "TRIGGER:-PT3H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function googleCalendarLink(lead: Lead, trial: TrialDate): string {
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: trialTitle(lead),
    dates: `${icsUtc(sgTime(trial.date, trial.start))}/${icsUtc(sgTime(trial.date, trial.end))}`,
    details: trialDetails(lead.lang),
    location: poolAddress(trial.poolSlug),
    ctz: "Asia/Singapore",
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

// ---------------------------------------------------------------------------
// Email (Resend REST API: https://resend.com/docs/api-reference/emails/send-email)
// ---------------------------------------------------------------------------
type Mail = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
  attachments?: { filename: string; content: string; content_type?: string }[];
};

async function sendMail(env: Env, mail: Mail, idempotencyKey: string) {
  // Trim stray spaces or quotes left over from copying the key into .env or Vercel.
  const key = env("RESEND_API_KEY")?.trim().replace(/^["']|["']$/g, "");
  const from = env("EMAIL_FROM")?.trim();
  if (!key || !from) return "skipped";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ from, ...mail }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return "sent";
}

const row = (k: string, v: string) =>
  `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top">${esc(k)}</td><td style="padding:4px 0">${v}</td></tr>`;

function whenText(trial: TrialDate | null, lang: "en" | "zh") {
  if (!trial) return lang === "zh" ? "以上日期都不方便（需要另约时间）" : "None of the dates suit (arrange another date)";
  return `${formatTrialDate(trial.date, lang)}, ${formatTimeRange(trial.start, trial.end, lang)}, ${poolOf(trial.poolSlug).name}`;
}

/** 1. Tell the club about the new sign-up. */
export async function notifyClub(env: Env, lead: Lead, trial: TrialDate | null, id: string) {
  const to = (env("CLUB_NOTIFY_EMAIL") || SITE.email).split(",").map((s) => s.trim()).filter(Boolean);
  const wa = lead.whatsapp.replace(/[^0-9]/g, "");
  const when = whenText(trial, "en");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<p><strong>New free-trial sign-up</strong></p>
<table style="border-collapse:collapse">
${row("Child", `${esc(lead.child_name)}, ${esc(lead.child_age)}`)}
${row("Swimming", esc(SWIM_EN[lead.swim_ability] ?? lead.swim_ability))}
${row("Trial", esc(when))}
${row("Parent", esc(lead.parent_name) + (lead.lang === "zh" ? " (prefers Chinese)" : ""))}
${row("WhatsApp", `<a href="https://wa.me/${wa}">${esc(lead.whatsapp)}</a>`)}
${row("Email", `<a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a>`)}
${row("From page", esc(lead.source_page ?? ""))}
</table>
<p><a href="${SITE.url}/admin/trials/">Open the sign-ups list</a></p>
</div>`;
  const text = [
    "New free-trial sign-up",
    `Child: ${lead.child_name}, ${lead.child_age}`,
    `Swimming: ${SWIM_EN[lead.swim_ability] ?? lead.swim_ability}`,
    `Trial: ${when}`,
    `Parent: ${lead.parent_name}${lead.lang === "zh" ? " (prefers Chinese)" : ""}`,
    `WhatsApp: ${lead.whatsapp} (https://wa.me/${wa})`,
    `Email: ${lead.email}`,
    `Sign-ups list: ${SITE.url}/admin/trials/`,
  ].join("\n");
  return sendMail(
    env,
    { to, reply_to: lead.email, subject: `New trial sign-up: ${lead.child_name}, ${lead.child_age} (${trial ? formatTrialDate(trial.date) : "date to arrange"})`, html, text },
    `club-${id}`,
  );
}

/** 2. Confirm to the parent, with a calendar invite when they picked a date. */
export async function confirmParent(env: Env, lead: Lead, trial: TrialDate | null, id: string) {
  const zh = lead.lang === "zh";
  const first = lead.parent_name.split(/\s+/)[0];
  const when = trial ? `${formatTrialDate(trial.date, lead.lang)}, ${formatTimeRange(trial.start, trial.end, lead.lang)}` : "";
  const address = trial ? poolAddress(trial.poolSlug) : "";
  const gcal = trial ? googleCalendarLink(lead, trial) : "";
  const T = zh
    ? {
        subject: trial ? `已收到：${lead.child_name} 的 Aegir 免费体验课，${formatTrialDate(trial.date, "zh")}` : `已收到：${lead.child_name} 的 Aegir 免费体验课申请`,
        hi: `${lead.parent_name} 您好，`,
        got: `谢谢您为 ${lead.child_name} 报名 Aegir 水球免费体验课。`,
        booked: `体验课时间：${when}。地址：${address}。日历邀请已附在这封邮件里。`,
        other: "您选择了另约时间，我们会通过 WhatsApp 和您确定日期。",
        bring: "请带：泳衣或泳裤、泳镜。体验课 1 小时，内容包括游泳、控球和基本球感。",
        gcal: "加到 Google 日历",
        q: `如需更改或有任何问题，请 WhatsApp ${SITE.phone}，或直接回复这封邮件。`,
        bye: "Aegir 水球俱乐部",
      }
    : {
        subject: trial ? `You're booked: ${lead.child_name}'s free Aegir trial, ${formatTrialDate(trial.date)}` : `We've got your free trial request for ${lead.child_name}`,
        hi: `Hi ${first},`,
        got: `Thanks for signing ${lead.child_name} up for a free water polo trial with Aegir.`,
        booked: `The trial is on ${when}, at ${address}. The calendar invite is attached to this email.`,
        other: "You asked for another date, so we'll WhatsApp you to find one that suits.",
        bring: "Please bring swimwear and goggles. The trial is 1 hour of swimming, ball skills and general ball sense.",
        gcal: "Add to Google Calendar",
        q: `To change the date or ask anything, WhatsApp us on ${SITE.phone} or reply to this email.`,
        bye: "Aegir Water Polo Club",
      };
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">
<p>${esc(T.hi)}</p>
<p>${esc(T.got)}</p>
<p><strong>${esc(trial ? T.booked : T.other)}</strong></p>
${trial ? `<p><a href="${esc(gcal)}">${esc(T.gcal)}</a></p>` : ""}
<p>${esc(T.bring)}</p>
<p>${esc(T.q)}</p>
<p>${esc(T.bye)}<br><a href="${SITE.url}${zh ? "/zh/" : "/"}">${esc(new URL(SITE.url).hostname)}</a></p>
</div>`;
  const text = [T.hi, "", T.got, "", trial ? T.booked : T.other, ...(trial ? ["", `${T.gcal}: ${gcal}`] : []), "", T.bring, "", T.q, "", T.bye].join("\n");
  const attachments = trial
    ? [{ filename: "aegir-free-trial.ics", content: Buffer.from(buildIcs(lead, trial, id)).toString("base64"), content_type: "text/calendar; charset=utf-8; method=PUBLISH" }]
    : undefined;
  return sendMail(env, { to: [lead.email], reply_to: SITE.email, subject: T.subject, html, text, attachments }, `parent-${id}`);
}

// ---------------------------------------------------------------------------
// 3. Google Calendar (service account, no extra packages)
// ---------------------------------------------------------------------------
const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

async function googleToken(email: string, privateKey: string) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: email, scope: "https://www.googleapis.com/auth/calendar.events", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const jwt = `${header}.${claims}.${signer.sign(privateKey).toString("base64url")}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

/** Adds the trial to the club's calendar. Parents are not invited from here (they get the .ics). */
export async function addToClubCalendar(env: Env, lead: Lead, trial: TrialDate | null) {
  const email = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const rawKey = env("GOOGLE_SERVICE_ACCOUNT_KEY");
  const calendarId = env("GOOGLE_CALENDAR_ID");
  if (!email || !rawKey || !calendarId || !trial) return "skipped";
  const key = rawKey.replace(/\\n/g, "\n"); // Vercel and .env files often store the key on one line
  const token = await googleToken(email, key);
  const wa = lead.whatsapp.replace(/[^0-9]/g, "");
  const event = {
    summary: `Trial: ${lead.child_name} (${lead.child_age})`,
    location: poolAddress(trial.poolSlug),
    description: [
      `Child: ${lead.child_name}, ${lead.child_age}`,
      `Swimming: ${SWIM_EN[lead.swim_ability] ?? lead.swim_ability}`,
      `Parent: ${lead.parent_name}${lead.lang === "zh" ? " (prefers Chinese)" : ""}`,
      `WhatsApp: ${lead.whatsapp} https://wa.me/${wa}`,
      `Email: ${lead.email}`,
      `Sign-ups: ${SITE.url}/admin/trials/`,
    ].join("\n"),
    start: { dateTime: `${trial.date}T${trial.start}:00+08:00`, timeZone: "Asia/Singapore" },
    end: { dateTime: `${trial.date}T${trial.end}:00+08:00`, timeZone: "Asia/Singapore" },
  };
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(event),
  });
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return "added";
}

/** Runs all three; never throws. */
export async function afterSignup(env: Env, lead: Lead, trial: TrialDate | null, id: string) {
  const jobs = { club_email: notifyClub(env, lead, trial, id), parent_email: confirmParent(env, lead, trial, id), calendar: addToClubCalendar(env, lead, trial) };
  const names = Object.keys(jobs) as (keyof typeof jobs)[];
  const results = await Promise.allSettled(Object.values(jobs));
  const out: Record<string, string> = {};
  results.forEach((r, i) => {
    out[names[i]] = r.status === "fulfilled" ? r.value : "failed";
    if (r.status === "rejected") console.error(`trial ${names[i]} failed:`, r.reason instanceof Error ? r.reason.message : r.reason);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Check-in: a player couldn't find their name and sent their details
// ---------------------------------------------------------------------------
export type NameRequest = {
  kind?: "missing" | "birth_year";
  name: string;
  birth_year: number;
  squad: string | null;
  note: string | null;
  session_date: string | null;
};

const dayText = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "";

/** Tells management a player is waiting to be added. Goes to ATTENDANCE_NOTIFY_EMAIL, or CLUB_NOTIFY_EMAIL. */
export async function notifyNameRequest(env: Env, req: NameRequest, id: string) {
  const to = (env("ATTENDANCE_NOTIFY_EMAIL") || env("CLUB_NOTIFY_EMAIL") || SITE.email).split(",").map((s) => s.trim()).filter(Boolean);
  const day = dayText(req.session_date);
  const link = `${SITE.url}/admin/name-requests/`;
  const fix = req.kind === "birth_year";
  const heading = fix ? "A player says their birth year on the list is wrong" : "A player couldn't find their name at check-in";
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<p><strong>${heading}</strong></p>
<table style="border-collapse:collapse">
${row("Name", esc(req.name))}
${row(fix ? "Birth year they gave" : "Birth year", esc(req.birth_year))}
${row("Group", esc(req.squad ?? "Not sure"))}
${req.note ? row("Note", esc(req.note)) : ""}
${row("Session", esc(day))}
</table>
<p><a href="${link}">${fix ? "Check it on the check-in requests list" : "Add them from the check-in requests list"}</a></p>
</div>`;
  const text = [
    heading,
    `Name: ${req.name}`,
    `${fix ? "Birth year they gave" : "Birth year"}: ${req.birth_year}`,
    `Group: ${req.squad ?? "Not sure"}`,
    ...(req.note ? [`Note: ${req.note}`] : []),
    `Session: ${day}`,
    `Check-in requests: ${link}`,
  ].join("\n");
  const subject = fix ? `Check-in: ${req.name}'s birth year needs checking (${day})` : `Check-in: ${req.name} isn't on the list (${day})`;
  return sendMail(env, { to, subject, html, text }, `name-request-${id}`);
}
