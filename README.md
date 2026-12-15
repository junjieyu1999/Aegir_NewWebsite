# Aegir Water Polo Club website

Static site built with [Astro](https://astro.build), deployed on Vercel from GitHub. Trial-form leads are saved to Supabase through one serverless function (`src/pages/api/trial.ts`). English at `/`, Chinese at `/zh/`.

## Run it locally

Requires Node 20+ (22 recommended).

```bash
npm install
cp .env.example .env     # then fill in values (see below)
npm run dev              # http://localhost:4321
```

Other commands: `npm run build` (production build into `.vercel/output`), `npm run check` (type check).

The site works without any env vars, except the trial form, which needs Supabase to save leads.

## One-time Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor**, paste `supabase/schema.sql`, run it. (Skip the table section if you already created these tables; the `enable row level security` lines at the bottom are the important part.)
3. Copy **Project URL** and the **service_role** key (Settings > API) into `.env` as `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
   - The service-role key bypasses row-level security. It is used only in `src/pages/api/trial.ts`, on the server. Never prefix it with `PUBLIC_` and never commit `.env`.
4. Leads appear in **Table Editor > trial_leads**. Change `status` as you follow up (new → contacted → trial_booked → attended → joined).

## Put it on GitHub and Vercel

```bash
git init
git add .
git commit -m "Initial Aegir website"
git branch -M main
git remote add origin https://github.com/<your-user>/aegir-waterpolo.git
git push -u origin main
```

1. On [vercel.com](https://vercel.com) choose **Add New > Project**, import the repo. Vercel detects Astro; no build settings needed.
2. Add the environment variables from `.env.example` under **Settings > Environment Variables**.
3. Deploy. You get a `*.vercel.app` preview URL. Test the trial form there.
4. When ready, add `aegirwaterpolo.com` under **Settings > Domains** and update DNS as Vercel instructs. Before switching DNS, export or note anything you need from Squarespace. Follow `LAUNCH_CHECKLIST.md`.

## Where to edit things

| What | Where |
|---|---|
| Phone, email, social links, pools, schedule, FAQs, reviews, coaches, achievements | `src/data/site.ts` (updates pages, footer and schema together) |
| Page copy | `src/pages/*.astro` (plain HTML inside; Chinese pages are in `src/pages/zh/`) |
| Page title and meta description | The `title=` and `description=` props at the top of each page |
| Blog articles | `src/content/blog/*.md` (add a file to add an article; add a link on `src/pages/blog/index.astro`) |
| Fees | `src/pages/schedule-and-pricing/index.astro` and `public/llms.txt` |
| Free trial dates (2nd Tuesday and 4th Friday; also feeds the form and Event schema) | `trialSchedule` in `src/data/site.ts` (pool, time, dates to skip, one-off extra dates) |
| Colours, fonts, layout | `src/styles/global.css` (CSS variables at the top) |
| Header, footer, SEO tags, JSON-LD | `src/layouts/Base.astro` and `src/lib/schema.ts` |
| Logo | Replace `public/logo.svg` (and `public/favicon.svg`) with your real logo |
| Share image | Replace `public/og-default.png` (1200×630) |
| Old-URL redirects | `vercel.json` |
| Plain-text summary for AI tools | `public/llms.txt` |

Anything shown in a yellow box on the site is a `[TODO]` placeholder. Search the code for `TODO` to find them all; they're also listed in `TODO.md`.

## Switching indexing on (launch day)

The site ships with `noindex` on every page and `Disallow: /` in robots.txt. To go live for search engines, set **one variable** in Vercel and redeploy:

```
PUBLIC_ALLOW_INDEXING=true
```

That switches the robots meta tag on every page and robots.txt (which then also points to `/sitemap-index.xml`).

## How the trial form works

1. The visitor submits the form on `/free-trial/` (or `/zh/free-trial/`).
2. The browser sends JSON to `/api/trial/` (note the trailing slash).
3. The function checks a hidden honeypot field, a minimum time since the form loaded, optional Cloudflare Turnstile, and the same rules as your database constraints. It then inserts into `trial_leads`.
4. The visitor is sent to the thank-you page, which fires a GA4 `generate_lead` event once. Mark that event as a **key event** in GA4. WhatsApp button clicks fire `whatsapp_click`.

Optional spam protection: create a free Cloudflare Turnstile widget and set `PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.

## Privacy note

The form collects children's names and ages. Keep the Supabase service-role key secret, keep RLS enabled, and publish a PDPA-compliant privacy policy (`/privacy/` is a placeholder).

## Attendance and admin pages (added Dec 2026)

The attendance app from the `aegir_attendance` repo now lives in this site, with the same database calls:

| Page | Who | What |
|---|---|---|
| `/attendance/check-in/` | Players (from the QR code) | Tap your name, type your birth year, done |
| `/attendance/` | Coaches and managers | Open today's session, show the QR code, live roll call |
| `/admin/` | Managers only | Admin home |
| `/admin/attendance/` | Managers only | Attendance dashboard |
| `/admin/trials/` | Managers only | Trial sign-ups from the website, with a status for each |

- Logins are the same staff usernames and passwords as before (Supabase Auth). "Admin" means role `manager` in the `staff` table.
- The pages only show data after login. The database checks the role on every call, so the page code being public is fine.
- Run `supabase/admin.sql` once in Supabase > SQL Editor so `/admin/trials/` can read sign-ups.
- The Supabase URL and publishable (anon) key default to the attendance app's values. Override them with `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` if needed. Never put the service_role key in a `PUBLIC_` variable.
- QR codes now point to `/attendance/check-in/` on this site. Old printed or shared links to the separate attendance site keep working only while that site stays up.
- These pages are left out of the sitemap and blocked in robots.txt.
