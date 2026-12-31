import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import vercel from "@astrojs/vercel";

const site = process.env.PUBLIC_SITE_URL || "https://aegirwaterpolo.com";

export default defineConfig({
  site,
  output: "static", // pages are static; only /api/trial runs on demand (see src/pages/api/trial.ts)
  adapter: vercel({ maxDuration: 60 }), // the AI monthly report can take ~30s
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [
    sitemap({
      filter: (page) => !page.includes("/thank-you/") && !page.includes("/admin/") && !page.includes("/attendance/") && !page.includes("/staff/"),
      i18n: { defaultLocale: "en", locales: { en: "en-SG", zh: "zh-Hans" } },
    }),
  ],
});
