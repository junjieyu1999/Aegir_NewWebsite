# Items still needed from you

**Content and facts**
1. **Real logo** (SVG/PNG): replace `public/logo.svg` and `public/favicon.svg`. Current files are placeholders.
2. **Photos**: kids training, teens, Bishan pool, Tampines pool, coaches. Placeholders show as dashed boxes.
3. **Safety details** (kids page, FAQ, blog): coach-to-child ratio, lifeguard presence, first-aid/CPR-AED cover, how contact is introduced.
4. **Minimum swimming requirement** for joining weekly classes.
5. **Youngest age accepted.** (Your poster says Under 16; you described priority audience 7–12.)
6. **Typical session description** (warm-up, skills, games) for the "what to expect" sections.
7. **Teen pathway**: what is actually offered towards competitive play and school teams.
8. **Club story / mission** for the About page, approved by the founder.
9. **Coaches**: verify names, roles and credentials on the Coaches page (copied from the current site; one name looks like a typo, "Keng THiam"); add photos and short bios; get permission to publish.
10. **Achievements**: verify against records (copied from the current site).
11. **Directions** (MRT, bus, parking) for each pool.
12. **Flippa Ball** facts for the comparison article (what it is in Singapore, who runs it, ages).
13. **Privacy policy** (PDPA) text.
14. **Revised fee poster**: confirm final quarterly figures for under-16 and 16–20 (the site currently shows $550 / $450* for under 16 and $400 for 16–20).
15. **Trial dates**: now automatic (2nd Tuesday and 4th Friday). Confirm the pool and time in `trialSchedule` in `src/data/site.ts`, and add public holidays or pool closures to its `skip` list.
16. **Google reviews link** (for the "what parents say" section) and any more reviews you want shown.
17. **Chinese copy review** by a native speaker, and the remaining Chinese pages (only Home, Free trial, Pricing exist).

**Technical**
18. **Schedule**: verify Tuesday/Friday 7–9pm (Bishan) and Sunday 12–2pm (Tampines) against your current timetable.
19. **Map coordinates** (lat/lng) for both pools in `src/data/site.ts` (`geo`), so they appear in schema.
20. **Supabase** project URL and service-role key; **GA4** ID; optional **Turnstile** keys.
21. **Domain / DNS** access for `aegirwaterpolo.com`.
22. **Company line** for the footer if required (UEN etc.).
