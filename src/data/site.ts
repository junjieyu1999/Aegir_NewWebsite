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
    { weekday: 2, nth: 2, poolSlug: "bishan", start: "19:00", end: "20:00" },
    { weekday: 5, nth: 4, poolSlug: "bishan", start: "19:00", end: "20:00" },
  ],
  skip: ["2026-12-25"] as string[], // "YYYY-MM-DD"
  extra: [] as { date: string; poolSlug: string; start: string; end: string }[],
};

// Parent FAQs. Shown on /faq/ and the U12 page, and in FAQ schema.
// Anything marked TODO is a guess or a gap for the coaches to confirm before launch.
export const faqs = [
  {
    q: "What happens in my child's first class?",
    a: "The first class is a free 1-hour trial at Bishan Swimming Complex, on the 2nd Tuesday or 4th Friday of the month. Coaches test your child's swimming, ball skills and general ball sense, then place them in the right group.",
    more: `Beginners learn through Flippa Ball games, a fun version of water polo for new players: swimming confidence, passing, ball control and teamwork. Bring swimwear, goggles and a bright personality. Every trial starts with a warm-up, then swimming and ball skills, so coaches can see how familiar and confident your child is in the pool. Younger or newer players spend more time on throwing and general ball sense, while older players with some experience join the rest of the group in training. After the hour, your child is welcome to stay and watch the rest of training, or even join in, with no pressure.`,
  },
  {
    q: "Is water polo safe for kids?",
    a: "Water polo is a contact team sport played in water, so coaches teach safe habits first, and beginners play Flippa Ball games before full water polo.",
    more: `Most of our coaches are registered water polo coaches with NROC (Singapore's National Registry of Coaches), and our team includes a lifesaving instructor trained in CPR-AED. <a href="/coaches/">Meet the coaches</a>. Each trial is run by a designated coach, with no more than 6 children in a trial session. Three coaches watch the pool at all times, every coach is trained in CPR-AED, and children can sit out and rest whenever their coach sees they need to.`,
  },
  {
    q: "Does my child need to be a strong swimmer?",
    a: "Not a strong swimmer, but your child does need to be able to swim and feel confident in the water. Coaches check this in the free trial before placing them.",
    more: `The U12 group builds swimming alongside ball skills. The U16 group is for players who are already comfortable swimming.`,
  },
  {
    q: "How does my child progress from U12 to U16 and beyond?",
    a: "U12 builds swimming, passing and teamwork through games. U16, for ages 13 to 16, adds speed, shooting, game awareness and positions. Experienced players then train for competitive match play, with a U21 group and a masters group after that.",
    more: `Aegir teams compete in the ActiveSG League, Pesta Sukan, Milo Cup and the Schools Water Polo League. See our <a href="/teens-water-polo/">U16 page</a> for recent results. Players move up by age bracket, counted by birth year rather than birthday: once past 10 they move into the U12 bracket, and once past 13 they move up to U16. A player who is capable and no longer challenged can also move up early. Competition teams are picked by availability, and most competitions fall in the school holidays, so please keep those dates free if your child wants to compete.`,
  },
  {
    q: "What age can my child start?",
    a: "Children can start from age 8. Aegir has U12 and U16 groups for children, a U21 group for experienced players aged 17 to 20, and a masters group for adults over 21.",
    more: `The free trial is for children aged 8 to 16. U21 and masters players can message us on WhatsApp to join.`,
  },
  {
    q: "How much does it cost?",
    a: "The free trial costs nothing. Monthly and quarterly fees for each group, and the one-time costs for new members, are on our schedule and pricing page.",
    more: `See the <a href="/schedule-and-pricing/">schedule and pricing page</a>.`,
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
// Bios are placeholders for Junjie to edit.
export const coaches = [
  { name: "Yu Lei", photo: "/images/coaches/yu-lei.webp", roles: ["Founder", "Women's national team coach"], bio: "Yu Lei founded Aegir in 2016 and coaches the women's national team. Yu Lei shapes how the club trains, from first-time swimmers to competition squads." },
  { name: "Toh Yida", photo: "/images/coaches/toh-yida.webp", roles: ["NROC water polo coach", "Raffles Institution coach (A Division champion, 2025)"], bio: "Yida coaches Aegir's players with a focus on sound technique and smart team play, and also coaches at Raffles Institution." },
  { name: "Yu Junjie", photo: "/images/coaches/yu-junjie.webp", roles: ["NROC water polo coach", "Former national team player", "Raffles Institution coach (A Division champion, 2025)"], bio: "Junjie is a former national team player who now coaches at Aegir and Raffles Institution. Junjie enjoys helping new players fall in love with the game." },
  { name: "Skyler Wang", photo: "/images/coaches/skyler-wang.webp", roles: ["NROC water polo coach", "Former youth national team player"], bio: "Skyler played for the youth national team and brings that experience to Aegir's younger players, with an emphasis on fun and fundamentals." },
  { name: "Derek Tan", photo: "/images/coaches/derek-tan.webp", roles: ["NROC water polo and swimming coach", "ACSI coach (C Division champion, 2025)"], bio: "Derek coaches both water polo and swimming, which helps new players build confidence in the water. Derek also coaches at ACS (Independent)." },
  { name: "Ben Peh", photo: "/images/coaches/ben-peh.webp", roles: ["NROC water polo coach", "Raffles Institution coach (A Division champion, 2025)", "Team Manager"], bio: "Ben coaches at Aegir and Raffles Institution and manages the team, keeping training and competitions running smoothly." },
  { name: "Keng Thiam", photo: "/images/coaches/keng-thiam.webp", roles: ["Lifesaving instructor, CPR-AED"], bio: "Keng Thiam is a lifesaving instructor trained in CPR-AED, and helps keep every session safe." },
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
  ["/u21-and-masters/", "U21 & Masters"],
  ["/schedule-and-pricing/", "Schedule & pricing"],
  ["/coaches/", "Coaches"],
  ["/faq/", "FAQ"],
];
export const navZh: [string, string][] = [
  ["/zh/", "首页"],
  ["/zh/kids-water-polo/", "U12"],
  ["/zh/teens-water-polo/", "U16"],
  ["/zh/u21-and-masters/", "U21 与成人组"],
  ["/zh/free-trial/", "免费体验"],
  ["/zh/schedule-and-pricing/", "时间表与收费"],
];
