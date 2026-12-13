import type { MetadataRoute } from "next";

// Each page is drawn on the server, so crawlers only get the pages worth indexing: players,
// clubs, countries and rankings. Twin Finder, Compare and every ?season= / ?show= variant are
// endless combinations of the same data, and AI training crawlers get nothing at all.
const AI_CRAWLERS = ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "Claude-Web",
  "anthropic-ai", "CCBot", "Bytespider", "Amazonbot", "meta-externalagent", "PerplexityBot",
  "Google-Extended", "Applebot-Extended", "Diffbot", "ImagesiftBot", "omgili", "Timpibot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: AI_CRAWLERS, disallow: "/" },
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/search", "/twins", "/compare", "/*?*season=", "/*?*show=",
                   "/*?*a=", "/*?*player="],
        crawlDelay: 5,
      },
    ],
    sitemap: "https://mercato.kanishka-sarkar.com/sitemap.xml",
  };
}
