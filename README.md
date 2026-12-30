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
| Logo | `public/logo.png` (full size), `public/logo-96.png` (header), `favicon.ico`, `favicon-32.png`, `apple-touch-icon.png` |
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
4. If set up (below), it emails the club, emails the parent a confirmation with a calendar invite, and adds the trial to the club's Google Calendar. If any of these fails, the sign-up is still saved and the error shows in the Vercel function logs.
5. The visitor is sent to the thank-you page, which fires a GA4 `generate_lead` event once. Mark that event as a **key event** in GA4. WhatsApp button clicks fire `whatsapp_click`.

Spam protection: create a free Cloudflare Turnstile widget and set `PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Turn this on once emails are set up, because the form sends an email to whatever address is typed in.

Every trial is at Bishan, so the form no longer asks for a pool. Email is required. Run the "Added Dec 2026" lines in `supabase/schema.sql` once to add the `email` column.

### Sign-up emails (Resend)

The code lives in `src/lib/notify.ts`. Nothing is sent until `RESEND_API_KEY` and `EMAIL_FROM` are set.

1. Sign up at resend.com (free: 3,000 emails a month, 100 a day).
2. **Domains > Add domain**: `aegirwaterpolo.com`. Add the DNS records Resend shows (an MX and TXT record on a `send` subdomain, and a DKIM TXT record) wherever the domain's DNS is managed, then press Verify. Until the domain is verified, Resend only delivers to the email address you signed up with.
3. **API Keys > Create API key** (sending access is enough). Set `RESEND_API_KEY` to it.
4. Set `EMAIL_FROM`, e.g. `Aegir Water Polo Club <trials@aegirwaterpolo.com>`, and `CLUB_NOTIFY_EMAIL` to whoever should hear about new sign-ups.

The club email has the parent's details, and replying to it goes to the parent. The parent's email is in English or Chinese to match the form, with an `.ics` invite attached and an "Add to Google Calendar" link. A parent who picks "none of these suit me" gets a confirmation without an invite.

### Club Google Calendar

1. In Google Cloud Console, create a project, enable the **Google Calendar API**, then create a **service account** and a **JSON key** for it.
2. In Google Calendar, open the calendar's **Settings and sharing > Share with specific people**, add the service account's email, and pick **Make changes to events**.
3. Set `GOOGLE_SERVICE_ACCOUNT_EMAIL` (`client_email` in the JSON), `GOOGLE_SERVICE_ACCOUNT_KEY` (`private_key`, kept on one line with `\n`), and `GOOGLE_CALENDAR_ID` (under **Integrate calendar**).

Each trial with a date becomes a 1-hour event with the child, parent, WhatsApp and email in its notes. Parents aren't added as guests; they get the invite by email instead.

## Privacy note

The form collects children's names and ages. Keep the Supabase service-role key secret, keep RLS enabled, and publish a PDPA-compliant privacy policy (`/privacy/` is a placeholder).

## Attendance and admin pages (added Dec 2026)

The attendance app from the `aegir_attendance` repo now lives in this site, with the same database calls:

Every staff login has a **level** in the `staff` table: **1 = coach**, **2 = management**. Staff sign in at `/staff/`, which sends coaches to `/attendance/` and management to `/admin/`.

| Page | Level | What |
|---|---|---|
| `/attendance/check-in/` | Players (from the QR code) | Tap your name, type your birth year, done |
| `/attendance/` | 1 | Open today's session, show the QR code, live roll call |
| `/attendance/players/` | 1 | Player list with group and last session (no birth years) |
| `/attendance/trials/` | 1 | Trial children from 3 days ago to 2 weeks ahead, mark who came (no parent contacts) |
| `/admin/` | 2 | Management home |
| `/admin/attendance/` | 2 | Attendance dashboard and CSV export |
| `/admin/trials/` | 2 | All trial sign-ups with parent contacts, status, CSV export |
| `/admin/players/` | 2 | Add, edit and archive players, CSV export |
| `/admin/name-requests/` | 2 | Check-in requests: players who couldn't find their name (add, link or dismiss) and wrong birth years (fix or dismiss) |
| `/attendance/plans/` | 1 | Quick check-in after each session, month goal per group, optional full plan, monthly notes from management |
| `/admin/reports/` | 2 | AI-written monthly report drafts per group (management and parents), to edit and save |
| `/admin/staff/` | 2 | Add logins, change a login's level, remove access |

- The database checks the caller's level on every call, so opening a level 2 page with a level 1 login shows "management only" and returns no data. The page code being public is fine.
- Setup, in Supabase > SQL Editor: run `supabase/admin.sql`, then `supabase/roles.sql`. `roles.sql` turns the old text role into a level (`manager` becomes 2, anything else 1) and is safe to run again. Run it again after re-running `admin.sql`.
- Sample accounts: see `supabase/sample_accounts.sql` (`coach.demo` is level 1, `manager.demo` is level 2). Choose their passwords yourself; never commit them.
- Adding logins on `/admin/staff/` needs `SUPABASE_SERVICE_ROLE_KEY` set on the server (Vercel environment variables), the same key the trial form uses.
- The Supabase URL and publishable (anon) key default to the attendance app's values. Override them with `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` if needed. Never put the service_role key in a `PUBLIC_` variable.
- QR codes now point to `/attendance/check-in/` on this site. Old printed or shared links to the separate attendance site keep working only while that site stays up.
- These pages are left out of the sitemap and blocked in robots.txt.

## Coach names, usual groups and passwords (added 30 Dec 2026)

- On `/admin/staff/` each login has a **name on check-ins** and a **usual group**. The usual group only pre-fills that coach's check-in, month goal and plan forms; they can pick any group. "Groups and their coaches" shows each group's usual coaches and who sent check-ins for it in a month, including coaches covering another group. Monthly reports list the same.
- Coach names stay out of what is sent to the AI for monthly reports.
- Passwords: management sets a temporary password when adding a login, or with **Reset password** on `/admin/staff/` (via `/api/admin/staff/`, which needs `SUPABASE_SERVICE_ROLE_KEY`). At the next sign-in the person must choose their own. Anyone signed in can use **change password** in the page header, which asks for their current password first. There is no reset by email, because staff usernames aren't real email addresses.
- Setup: run `supabase/roles.sql`, then `supabase/plans.sql`, then `supabase/name_requests.sql` again. All are safe to run again.

## "Can't find your name?" at check-in (added Dec 2026)

- On `/attendance/check-in/` a player who isn't on the list taps **Can't find your name?** and sends their full name, birth year, group (or "Not sure") and an optional note. No contact details are asked for.
- It is saved through `request_missing_name()` in `supabase/name_requests.sql`, which only works with the session's live QR code while check-in is open, limits each session to 25 requests, and turns away a name that is already on the active list. The public key can't read the requests.
- The page posts to `/api/attendance/name-request/`, which saves the request and emails management with Resend (the same `RESEND_API_KEY` and `EMAIL_FROM` as trial sign-ups) at `ATTENDANCE_NOTIFY_EMAIL`, or `CLUB_NOTIFY_EMAIL` when that is blank. If the website route can't be reached, the page saves straight to the database and only the email is skipped.
- Management handles them on `/admin/name-requests/`: **Add as new player** (name, group and birth year can be corrected), **Already on the list** (links to a similar name and makes an archived player active again) or **Dismiss**. Adding or linking can mark the player for that session, late if the request came more than 15 minutes after the start. The Management overview shows how many are waiting.
- A player whose birth year is refused (or who is locked out after wrong tries) can tap **My birth year is right, tell the club** and send the year they think is right. Management sees it on the same page and can **Change birth year**, which also clears the lock and can mark them for that session.
- Handled requests are deleted after 90 days. Setup: run `supabase/name_requests.sql` after `roles.sql`. It is safe to run again.

## Check-ins, month goals and monthly reports (added Dec 2026)

- Groups: U12 Beginner, U12 Intermediate, U16, U21 and Masters. The list lives in `squad_ok()` in `supabase/roles.sql` (copied into `plans.sql`) and `SQUADS` in `public/attendance/common.js`. Plain "U12" is still allowed for players not placed yet and for records from before the split.

- After each session a coach leaves a quick check-in at `/attendance/plans/`: group, date, theme (from the month's 4 themes), a 1–5 rating and a few lines on how it went. They can talk instead of typing in two ways: the phone keyboard's microphone (stays on the phone), or "Record a voice note", which sends up to 3 minutes of audio to `/api/plans/transcribe/` and OpenAI's `gpt-transcribe` (about US$0.0045 a minute). The audio is not saved; the text lands in the box for the coach to check before tidying.
- "Tidy and save" sends it to `/api/plans/tidy/`, where OpenAI's GPT-6 Luna sorts it into one win, one concern and other notes. The coach sees that next to what they wrote and picks which to save. What they typed is kept in the `raw` column.
- Each group's coaches set their own month goal (goal, 3 ways we'll know, 4 weekly themes). A full 120-minute session plan (six timed blocks, 15/15/35/35/12/8 by default) is still there but optional.
- At `/admin/reports/`, management picks a month and group and presses "Write drafts". `/api/admin/report/` sends the month goal, check-ins, any full plans and attendance counts to OpenAI's GPT-6.2 Sol and saves three drafts: for management, for the group's coaches and for parents. Player names are replaced with "a player" and coach names aren't sent. Coaches read their note under "Summaries" once management saves the report as final.
- Setup: run `supabase/plans.sql` after `roles.sql` (it is safe to run again, and upgrades the first version), and set `OPENAI_API_KEY` in Vercel. `OPENAI_TIDY_MODEL`, `OPENAI_REPORT_MODEL` and `OPENAI_TRANSCRIBE_MODEL` can switch models without a code change. Requests are sent with `store: false`. Without the key, check-ins still save as typed and the report button says the AI is off.
- Cost: a tidy-up is a fraction of a cent; a monthly report is a few cents per group.
