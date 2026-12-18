# Items still needed from you

**Content and facts**
1. **Real logo** (SVG/PNG): replace `public/logo.svg` and `public/favicon.svg`. Current files are placeholders.
2. **Photos**: done for the page headers and coaches. Optional: a photo of each pool.
3. **Safety details** (kids page, FAQ, blog): coach-to-child ratio, lifeguard presence, first-aid/CPR-AED cover, how contact is introduced.
4. **Minimum swimming requirement** for joining weekly classes.
5. **Youngest age accepted** (the site lists U12 and U16 groups).
6. **Typical session description** (warm-up, skills, games) for the "what to expect" sections.
7. **Teen pathway**: what is actually offered towards competitive play and school teams.
8. **Club story / mission** for the About page, approved by the founder.
9. **Coaches**: verify names, roles and credentials on the Coaches page (copied from the current site; one name looks like a typo, "Keng THiam"); photos are added; add short bios; get permission to publish.
10. **Achievements**: verify against records (copied from the current site).
11. **Directions** (MRT, bus, parking) for each pool.
12. **Flippa Ball** facts for the comparison article (what it is in Singapore, who runs it, ages).
13. **Privacy policy** (PDPA) text.
14. **Fees**: updated Dec 2026 (U12 and U16 $200/month or $550/$450 a quarter, U21 $150 or $400, masters $60). The school-holiday footnote was removed.
15. **Trial dates**: now automatic (2nd Tuesday and 4th Friday, 1 hour). Trials are at Bishan. Confirm the start time (assumed 7–8pm) in `trialSchedule` in `src/data/site.ts`, and add public holidays or pool closures to its `skip` list.
16. **Google reviews**: link added. Send any more reviews you want quoted on the site.
17. **Chinese copy review** by a native speaker, and the remaining Chinese pages (only Home, Free trial, Pricing exist).

**Technical**
18. **Schedule**: training is Tuesday and Friday 7–9pm (Bishan) and Sunday 12–2pm (Tampines). Add the extra day when it is set.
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

- Coaches to confirm the yellow TODO notes in the parent FAQs (`faqs` in `src/data/site.ts`) and on the U12 and U16 pages: session flow, children per coach and pool supervision, any minimum swimming standard, and who decides when a player moves up.
- Native speaker to review the new Chinese U12 and U16 pages.
- Fees now appear only on the schedule and pricing pages; other pages link there.

## U21 and masters page (added Dec 2026)

- Fill the TODO notes on `/u21-and-masters/` and `/zh/u21-and-masters/`: who can join U21, masters minimum age and whether beginners can join, which sessions each group attends, and whether adults can take the free trial (the trial form is written for children).
