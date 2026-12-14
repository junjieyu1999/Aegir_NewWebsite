# Launch checklist

## Before launch (on the Vercel preview URL)
- [ ] Every `[TODO]` is resolved (see `TODO.md`); search the site for "TODO" and fix all
- [ ] Real logo, photos (with descriptive alt text, width/height set) and `og-default.png` added
- [ ] Submit a real test lead on the preview; confirm a row appears in Supabase `trial_leads`
- [ ] Test the form on a phone, in English and Chinese, with and without a `+65` prefix
- [ ] Chinese copy reviewed by a native speaker
- [ ] Prices, schedule, address and phone match your poster and the live site exactly
- [ ] Run Lighthouse (mobile) on Home, Kids, Free trial; target 95+ for performance, accessibility, best practices, SEO
- [ ] Privacy policy written (PDPA, children's data, retention, contact for data requests)
- [ ] Coach names and credentials verified; get each coach's OK to be listed
- [ ] GA4 property created; set `PUBLIC_GA4_ID`; in GA4 mark `generate_lead` as a key event
- [ ] Confirm `whatsapp_click` events appear in GA4 DebugView
- [ ] Validate schema at https://validator.schema.org and Google's Rich Results Test (FAQ, breadcrumbs, business)

## Launch day
- [ ] Add `aegirwaterpolo.com` (and `www`) in Vercel > Domains; update DNS; confirm HTTPS
- [ ] Check old Squarespace URLs redirect: `/about-us`, `/training`, `/sign-up`, `/privacy-policy`, `/cart`
- [ ] Set `PUBLIC_ALLOW_INDEXING=true` in Vercel and redeploy
- [ ] Confirm `https://aegirwaterpolo.com/robots.txt` shows `Allow: /` and a sitemap line
- [ ] Confirm page source of Home has `index,follow` (no `noindex`)
- [ ] Cancel or downgrade Squarespace only after you've confirmed the domain is serving the new site

## Google Search Console
- [ ] Add the property (Domain property via DNS TXT is easiest)
- [ ] Submit `https://aegirwaterpolo.com/sitemap-index.xml`
- [ ] URL Inspection > Request indexing for Home, Kids, Free trial, FAQ, both pool pages
- [ ] Check Page indexing report for "Excluded by noindex" errors after launch

## Google Business Profile
- [ ] Claim or update the profile; name exactly "Aegir Water Polo Club"
- [ ] Use the same phone and address as the site; add the website link and both pools if appropriate
- [ ] Add categories, hours, photos, and a link to the free-trial page
- [ ] Reply to existing Google reviews; ask happy parents for new ones

## Post-launch monitoring (4 weeks)
**Week 1**
- [ ] Daily: new rows in `trial_leads`; reply to every lead by WhatsApp the same day
- [ ] Check Vercel logs for `/api/trial` errors
- [ ] Search Console: coverage, sitemap status, crawl errors
**Week 2**
- [ ] Review GA4: visitors, form starts vs `generate_lead`, WhatsApp clicks, mobile vs desktop
- [ ] Search Console: queries and impressions; note which pages show
- [ ] Fix any 404s and redirect gaps found in logs/Search Console
**Week 3**
- [ ] Check rankings for: "water polo classes for kids Singapore", "water polo Singapore", "youth water polo training Singapore"
- [ ] Ask ChatGPT/Gemini/Google AI Overviews the target questions and note what they say about Aegir; fix any wrong facts in `public/llms.txt` and the FAQ
- [ ] Publish or expand a blog article
**Week 4**
- [ ] Compare lead volume and trial → member conversion (update `trial_leads.status`)
- [ ] Re-run Lighthouse; fix regressions
- [ ] List next improvements (Chinese pages for the rest of the site, more reviews, photos)
