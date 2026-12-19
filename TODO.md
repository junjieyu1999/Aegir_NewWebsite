# Items still needed from you

**Content and facts**
1. **Logo**: added Dec 2026 (`public/logo.png`, `logo-96.png`, favicons). Send an SVG version if you have one, for sharper display.
2. **Photos**: done for the page headers and coaches. Optional: team photos and a photo of each pool.
3. **Coach bios**: placeholder bios are on the Coaches page (`bio` in `coaches`, `src/data/site.ts`). Junjie to edit them and get each coach's OK to publish.
4. **Privacy policy**: written (Dec 2026). Confirm how long trial details and former members' records are kept, and have someone check it before launch.
5. **Fees**: updated Dec 2026 (U12 and U16 $200/month or $550/$450 a quarter, U21 $150 or $400, masters $60).
6. **Trial dates**: automatic (2nd Tuesday and 4th Friday, 7–8pm at Bishan). Add public holidays or pool closures to the `skip` list in `trialSchedule`.
7. **Google reviews**: link added. Send any more reviews you want quoted on the site.
8. **Chinese copy review** by a native speaker (Home, Free trial, Pricing, U12, U16, U21 and masters).
9. **Done Dec 2026**: first session, safety, swimming standard, youngest age (8), moving up, Flippa Ball, About, pool directions, training days, U21 and masters, no adult trials.

**Technical**
18. **Schedule**: training is Tuesday and Friday 7–9pm (Bishan) and Sunday 12–2pm (Tampines). U12, U16 and U21 train at all three; masters on Sundays.
19. **Map coordinates** (lat/lng) for both pools in `src/data/site.ts` (`geo`), so they appear in schema.
20. **Supabase** project URL and service-role key; **GA4** ID; optional **Turnstile** keys.
21. **Domain / DNS** access for `aegirwaterpolo.com`.
22. **Company line** for the footer if required (UEN etc.).

## Sign-up emails and calendar (added Dec 2026)

- Run the "Added Dec 2026" email lines in `supabase/schema.sql` in Supabase.
- Resend: sign up, verify `aegirwaterpolo.com` (DNS records), set `RESEND_API_KEY`, `EMAIL_FROM`, `CLUB_NOTIFY_EMAIL`. See README.
- Google Calendar: service account, share the calendar with it, set the three `GOOGLE_*` variables. See README.
- Turn on Cloudflare Turnstile before launch, since the form now sends emails.

## Parent FAQs and Chinese pages (added Dec 2026)

- Native speaker to review the new Chinese U12 and U16 pages.
- Fees now appear only on the schedule and pricing pages; other pages link there.

## U21 and masters page (added Dec 2026)

- Filled Dec 2026. The trial form now accepts ages 8 to 16 only, since U21 and masters have no trial.

## Coach and management pages (added Dec 2026)

- In Supabase > SQL Editor, run `supabase/admin.sql`, then `supabase/roles.sql`. Existing logins keep working: managers become level 2, coaches level 1.
- Create the two sample logins (`coach.demo`, `manager.demo`) with passwords you choose, as `supabase/sample_accounts.sql` explains, then run that file. Delete them before launch if you don't want them.
- Set `SUPABASE_SERVICE_ROLE_KEY` in Vercel so `/admin/staff/` can add logins.
- Test: sign in at `/staff/` as each sample login and check that the coach can't open `/admin/` pages.

## U12 Beginner and Intermediate (added Dec 2026)

- Run `supabase/roles.sql` again, then `supabase/plans.sql` again, in Supabase > SQL Editor. Both are safe to rerun.
- On Admin > Players, move each U12 player into U12 Beginner or U12 Intermediate. Until then they show as "U12 (not placed yet)".
- Coaches pick the level on each check-in and month goal; each level gets its own monthly report.
- Have a Chinese speaker check the new paragraph on /zh/kids-water-polo/.

## Check-ins and AI reports (added Dec 2026)

- Run `supabase/plans.sql` in Supabase > SQL Editor (after `roles.sql`).
- Set your OpenAI API key as `OPENAI_API_KEY` in Vercel and in `.env` for local testing, then run `npm install`.
- Voice notes need the site on https (or localhost) for the microphone, and each coach allows the microphone the first time. Tell coaches recordings go to OpenAI and not to say players' names.
- Try it: as `coach.demo`, add a month goal and a couple of check-ins at `/attendance/plans/`; as `manager.demo`, write the drafts at `/admin/reports/` and save as final; then as `coach.demo`, open Summaries.
