// Single source of truth for NAP (name, address, phone), pools, fees, FAQs and testimonials.
// Edit here and every page, the footer and the JSON-LD update together.

export const SITE = {
  name: "Aegir Water Polo Club",
  url: (import.meta.env.PUBLIC_SITE_URL || "https://aegirwaterpolo.com").replace(/\/$/, ""),
  phone: "+65 9871 2532",
  phoneE164: "+6598712532",
  email: "aegirpolo@gmail.com",
  whatsapp: "https://wa.me/6598712532",
  social: {
    facebook: "https://www.facebook.com/aegirpolo/",
    instagram: "https://www.instagram.com/aegir_waterpolo",
    tiktok: "https://www.tiktok.com/@aegirwaterpolo",
  },
  tagline: "Stronger Together, Unstoppable in the Water!",
  googleReviews:
    "https://www.google.com/maps/place/Aegir+Water+Polo+Club/@1.3540935,103.8500788,17z/data=!4m8!3m7!1s0x31da17ab26627fd7:0x49f49dfcc0593622!8m2!3d1.3540935!4d103.8500788!9m1!1b1!16s%2Fg%2F11smqmcdqk",
};

export const pools = [
  {
    slug: "bishan",
    name: "Bishan Swimming Complex",
    street: "1 Bishan Street 14",
    postal: "579778",
    days: ["Tuesday", "Friday"],
    opens: "19:00",
    closes: "21:00",
    when: "Tuesday and Friday, 7–9pm",
    // TODO: verify and fill in. Schema omits geo until both values are set.
    geo: null as null | { lat: number; lng: number },
  },
  {
    slug: "tampines",
    name: "Tampines Hub",
    street: "1 Tampines Walk",
    postal: "528523",
    days: ["Sunday"] as string[],
    opens: "12:00",
    closes: "14:00",
    when: "Sunday, 12–2pm",
    geo: null as null | { lat: number; lng: number },
  },
];

// Free trial dates: the 2nd Tuesday and 4th Friday of every month (Singapore time).
// Dates are worked out automatically from these rules. Edit the pool or time here,
// add dates with no trial to `skip` (holidays, pool closures), and one-off trials to `extra`.
export const trialSchedule = {
  rules: [
    // weekday: 0 = Sunday ... 2 = Tuesday ... 5 = Friday. nth: which one in the month.
    // TODO: confirm the pool and start time for the 1-hour trials (assumed Bishan, 7–8pm).
    { weekday: 2, nth: 2, poolSlug: "bishan", start: "19:00", end: "20:00" },
    { weekday: 5, nth: 4, poolSlug: "bishan", start: "19:00", end: "20:00" },
  ],
  skip: ["2026-12-25"] as string[], // "YYYY-MM-DD"
  extra: [] as { date: string; poolSlug: string; start: string; end: string }[],
};

export const faqs = [
  {
    q: "Is water polo safe for kids?",
    a: "Water polo is a contact team sport played in water, so coaches teach safe habits before any game play.",
    more: `<span class="todo">[TODO: supply safety policy, coach-to-child ratio and lifeguard/first-aid details]</span>`,
  },
  {
    q: "Does my child need to be a strong swimmer?",
    a: "Not to book a trial. In the free 1-hour trial, coaches test your child's swimming, ball skills and general ball sense, then place them in the right group.",
    more: `<span class="todo">[TODO: state the minimum swimming requirement for joining weekly classes]</span>`,
  },
  {
    q: "What age can my child start?",
    a: "Aegir has U12 and U16 groups for children, a U21 group, and a masters group for adults and ex-players.",
    more: `<span class="todo">[TODO: confirm youngest age accepted]</span>`,
  },
  {
    q: "How much does it cost?",
    a: "The free trial costs nothing. After that, U12 and U16 are $200 a month or $550 a quarter ($450 for the 4th quarter), U21 is $150 a month or $400 a quarter, and masters is $60 a month, plus a one-time $80 registration (includes 2 tees) and a $100 deposit.",
    more: `See the full breakdown on the <a href="/schedule-and-pricing/">schedule and pricing page</a>.`,
  },
  {
    q: "What should we bring to the trial?",
    a: "Bring swim trunks (or swimsuit), goggles and a bright personality. The trial is a 1-hour session at Bishan Swimming Complex on the 2nd Tuesday or 4th Friday of the month.",
    more: "",
  },
];

export const testimonials = [
  {
    name: "Chean Hong Ooi",
    text: "This water polo club? Oh, it's totally more like a family than just a club. My two boys have been part of it for a bit now. And get this: they don't just teach the kids water polo; they also really focus on helping them pick up awesome life values and become good people.",
  },
  {
    name: "Leonard Ong",
    text: "My 3 boys trained in Aegir. One of the best water polo clubs in Singapore. Very hands on coaches. Focus on camaraderie, resilience and grit! Highly recommend!",
  },
  {
    name: "Lindsey Lim",
    text: "Although my 9 year old son has only been with this club for about two months, the impact it’s had on him has been amazing. He has completely fallen in love with water polo, and that’s a huge credit to the coaches and the positive environment they have created. He genuinely looks forward to every training session and, if it were up to him, he wouldn’t miss one—even when he’s feeling under the weather! The coaches are encouraging, dedicated, and clearly passionate about helping every child improve while making training enjoyable. It’s wonderful to see not only his skills developing but also his confidence, discipline, and enthusiasm growing week by week. As a parent, there’s nothing more rewarding than seeing your child so excited about a sport. If you’re thinking about introducing your child to water polo, I highly recommend giving this club a try. We’re so glad we did!",
  },
];

// Copied from the current site. VERIFY every line against the live site before launch.
export const coaches = [
  { name: "Yu Lei", photo: "/images/coaches/yu-lei.webp", roles: ["Founder", "Women's national team coach"] },
  { name: "Toh Yida", photo: "/images/coaches/toh-yida.webp", roles: ["NROC water polo coach", "Raffles Institution coach (A Division champion, 2025)"] },
  { name: "Yu Junjie", photo: "/images/coaches/yu-junjie.webp", roles: ["NROC water polo coach", "Former national team player", "Raffles Institution coach (A Division champion, 2025)"] },
  { name: "Skyler Wang", photo: "/images/coaches/skyler-wang.webp", roles: ["NROC water polo coach", "Former youth national team player"] },
  { name: "Derek Tan", photo: "/images/coaches/derek-tan.webp", roles: ["NROC water polo and swimming coach", "ACSI coach (C Division champion, 2025)"] },
  { name: "Ben Peh", photo: "/images/coaches/ben-peh.webp", roles: ["NROC water polo coach", "Raffles Institution coach (A Division champion, 2025)", "Team Manager"] },
  { name: "Keng Thiam", photo: "/images/coaches/keng-thiam.webp", roles: ["Lifesaving instructor, CPR-AED"] },
];

export const achievements = [
  { year: 2026, items: ["ActiveSG Beach Water Polo U14: gold", "Schools Water Polo League (Open): gold", "ActiveSG Beach Water Polo U12: silver"] },
  { year: 2025, items: ["ActiveSG League (U15): silver", "Pesta Sukan (Masters): gold", "World Aquatics Masters (35+): gold"] },
  { year: 2024, items: ["Pesta Sukan (Men's Masters): gold", "Pesta Sukan (U16): silver", "Milo Cup (U16): silver and bronze"] },
  { year: 2023, items: ["Pesta Sukan (U16): gold", "ActiveSG League (U14): silver", "SWP National League (Open): 3rd place"] },
];

export const navEn: [string, string][] = [
  ["/", "Home"],
  ["/kids-water-polo/", "U12"],
  ["/teens-water-polo/", "U16"],
  ["/schedule-and-pricing/", "Schedule & pricing"],
  ["/coaches/", "Coaches"],
  ["/faq/", "FAQ"],
];
export const navZh: [string, string][] = [
  ["/zh/", "首页"],
  ["/zh/free-trial/", "免费体验"],
  ["/zh/schedule-and-pricing/", "时间表与收费"],
];
