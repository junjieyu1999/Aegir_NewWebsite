import { pools, trialSchedule } from "~/data/site";

export type TrialDate = {
  date: string; // "YYYY-MM-DD"
  poolSlug: string;
  poolName: string;
  start: string; // "HH:MM", Singapore time
  end: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in Singapore as "YYYY-MM-DD", whatever time zone the server runs in. */
export function todayInSingapore(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The nth given weekday of a month (month 1–12), or null if the month has fewer. */
export function nthWeekday(year: number, month: number, weekday: number, nth: number): string | null {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const day = 1 + ((weekday - firstDow + 7) % 7) + (nth - 1) * 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day > daysInMonth ? null : `${year}-${pad(month)}-${pad(day)}`;
}

const poolName = (slug: string) => pools.find((p) => p.slug === slug)?.name ?? slug;

/** Upcoming trial dates from today (inclusive, Singapore time), soonest first. */
export function upcomingTrialDates(count = 4, now: Date = new Date()): TrialDate[] {
  const today = todayInSingapore(now);
  let [year, month] = today.split("-").map(Number);
  const found = new Map<string, TrialDate>();
  for (const e of trialSchedule.extra) {
    if (e.date >= today) found.set(e.date, { ...e, poolName: poolName(e.poolSlug) });
  }
  for (let i = 0; i < 12; i++) {
    for (const r of trialSchedule.rules) {
      const d = nthWeekday(year, month, r.weekday, r.nth);
      if (d && d >= today && !trialSchedule.skip.includes(d) && !found.has(d)) {
        found.set(d, { date: d, poolSlug: r.poolSlug, poolName: poolName(r.poolSlug), start: r.start, end: r.end });
      }
    }
    month++;
    if (month > 12) { month = 1; year++; }
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, count);
}

/** For the form API: is this one of the next few real trial dates? */
export function isValidTrialDate(value: unknown, now: Date = new Date()): value is string {
  return typeof value === "string" && upcomingTrialDates(8, now).some((t) => t.date === value);
}

/** "Tue, 12 Jan" (en) or "1月12日周二" (zh). */
export function formatTrialDate(date: string, lang: "en" | "zh" = "en"): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "zh" ? "zh-SG" : "en-SG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** "7–9pm" (en) or "晚上 7–9 点" (zh) from "19:00" and "21:00". */
export function formatTimeRange(start: string, end: string, lang: "en" | "zh" = "en"): string {
  const f = (t: string) => {
    const [hh, mm] = t.split(":").map(Number);
    return { h: hh, text: `${hh % 12 || 12}${mm ? ":" + pad(mm) : ""}`, ap: hh >= 12 ? "pm" : "am" };
  };
  const a = f(start), b = f(end);
  if (lang === "zh") {
    const period = a.h < 12 ? "上午" : a.h < 14 ? "中午" : a.h < 18 ? "下午" : "晚上";
    return `${period} ${a.text}–${b.text} 点`;
  }
  return a.ap === b.ap ? `${a.text}–${b.text}${b.ap}` : `${a.text}${a.ap}–${b.text}${b.ap}`;
}
