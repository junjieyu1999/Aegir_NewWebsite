import type { APIRoute } from "astro";

// Flip PUBLIC_ALLOW_INDEXING=true in Vercel env vars at launch.
const allow = import.meta.env.PUBLIC_ALLOW_INDEXING === "true";
const site = (import.meta.env.PUBLIC_SITE_URL || "https://aegirwaterpolo.com").replace(/\/$/, "");

export const GET: APIRoute = () => {
  const body = allow
    ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin/\nDisallow: /attendance/\nDisallow: /staff/\n\nSitemap: ${site}/sitemap-index.xml\n`
    : `User-agent: *\nDisallow: /\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
