# Items still needed from you

**Content and facts**
1. **Real logo** (SVG/PNG): replace `public/logo.svg` and `public/favicon.svg`. Current files are placeholders.
2. **Photos**: done for the page headers and coaches. Optional: a photo of each pool.
3. **Safety details** (kids page, FAQ, blog): coach-to-child ratio, lifeguard presence, first-aid/CPR-AED cover, how contact is introduced.
4. **Minimum swimming requirement** for joining weekly classes.
5. **Youngest age accepted** (the site now lists U10, U12, U14 and U16 groups).
6. **Typical session description** (warm-up, skills, games) for the "what to expect" sections.
7. **Teen pathway**: what is actually offered towards competitive play and school teams.
8. **Club story / mission** for the About page, approved by the founder.
9. **Coaches**: verify names, roles and credentials on the Coaches page (copied from the current site; one name looks like a typo, "Keng THiam"); photos are added; add short bios; get permission to publish.
10. **Achievements**: verify against records (copied from the current site).
11. **Directions** (MRT, bus, parking) for each pool.
12. **Flippa Ball** facts for the comparison article (what it is in Singapore, who runs it, ages).
13. **Privacy policy** (PDPA) text.
14. **Fees**: updated Dec 2026 (U10–U16 $200/month or $550/$450 a quarter, U21 $150 or $400, masters $60). The school-holiday footnote was removed.
15. **Trial dates**: now automatic (2nd Tuesday and 4th Friday, 1 hour). Confirm the pool and start time (assumed Bishan, 7–8pm) in `trialSchedule` in `src/data/site.ts`, and add public holidays or pool closures to its `skip` list.
16. **Google reviews link** (for the "what parents say" section) and any more reviews you want shown.
17. **Chinese copy review** by a native speaker, and the remaining Chinese pages (only Home, Free trial, Pricing exist).

**Technical**
18. **Schedule**: training is Tuesday, Friday and Saturday. Add the Saturday pool and time, confirm Tuesday/Friday 7–9pm at Bishan, and say if and when Tampines is used. Add the extra day when it is set.
19. **Map coordinates** (lat/lng) for both pools in `src/data/site.ts` (`geo`), so they appear in schema.
20. **Supabase** project URL and service-role key; **GA4** ID; optional **Turnstile** keys.
21. **Domain / DNS** access for `aegirwaterpolo.com`.
22. **Company line** for the footer if required (UEN etc.).
