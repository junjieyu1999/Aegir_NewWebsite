import { SITE, pools, faqs } from "~/data/site";
import { upcomingTrialDates } from "~/lib/trialDates";

const abs = (p: string) => (p.startsWith("http") ? p : SITE.url + p);
const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\[TODO[^\]]*\]/g, "").replace(/\s+/g, " ").trim();

const poolPlace = (p: (typeof pools)[number]) => ({
  "@type": "SportsActivityLocation",
  "@id": `${SITE.url}/pools/${p.slug}/#place`,
  name: `${SITE.name} at ${p.name}`,
  telephone: SITE.phone,
  url: `${SITE.url}/pools/${p.slug}/`,
  address: {
    "@type": "PostalAddress",
    streetAddress: p.street,
    addressLocality: "Singapore",
    postalCode: p.postal,
    addressCountry: "SG",
  },
  ...(p.geo ? { geo: { "@type": "GeoCoordinates", latitude: p.geo.lat, longitude: p.geo.lng } } : {}),
  ...(p.days.length && p.opens && p.closes
    ? { openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: p.days, opens: p.opens, closes: p.closes }] }
    : {}),
});

export const clubSchema = () => ({
  "@type": ["SportsClub", "LocalBusiness"],
  "@id": `${SITE.url}/#club`,
  name: SITE.name,
  url: SITE.url + "/",
  telephone: SITE.phone,
  email: SITE.email,
  slogan: SITE.tagline,
  image: `${SITE.url}/og-default.png`,
  logo: `${SITE.url}/logo.png`,
  sameAs: [...Object.values(SITE.social), SITE.googleReviews],
  areaServed: { "@type": "Country", name: "Singapore" },
  address: pools.map((p) => ({
    "@type": "PostalAddress",
    streetAddress: p.street,
    addressLocality: "Singapore",
    postalCode: p.postal,
    addressCountry: "SG",
  })),
  location: pools.map(poolPlace),
});

export const poolSchema = (slug: string) => {
  const p = pools.find((x) => x.slug === slug)!;
  return poolPlace(p);
};

export const faqSchema = (n = faqs.length) => ({
  "@type": "FAQPage",
  mainEntity: faqs.slice(0, n).map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: strip(f.a + " " + f.more) },
  })),
});

export const breadcrumbSchema = (crumbs: { name: string; href?: string }[], current: string) => ({
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map((c, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: c.name,
    item: abs(c.href ?? current),
  })),
});

export const eventSchemas = () =>
  upcomingTrialDates(4).map((e) => {
    const p = pools.find((x) => x.slug === e.poolSlug)!;
    return {
      "@type": "Event",
      name: `Free water polo trial at ${p.name}`,
      startDate: `${e.date}T${e.start}:00+08:00`,
      endDate: `${e.date}T${e.end}:00+08:00`,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: poolPlace(p),
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: 0, priceCurrency: "SGD", url: `${SITE.url}/free-trial/`, availability: "https://schema.org/InStock" },
      organizer: { "@id": `${SITE.url}/#club` },
    };
  });
