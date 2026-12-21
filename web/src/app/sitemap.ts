import type { MetadataRoute } from "next";
import { currentClubIds, currentNationIds, topPlayerIds } from "@/lib/data";
import { STORIES } from "@/lib/stories";

const SITE = "https://mercato.kanishka-sarkar.com";
// every page is a server render, so only the players people actually look up
const SITEMAP_PLAYERS = 1000;

/** The pages Google should know about: the main pages, the 1,000 most valuable players,
 *  then each current top five club and country. Rebuilt with each deploy and refreshed
 *  with the data's own cache. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [players, clubs, nations] = await Promise.all([
    topPlayerIds(SITEMAP_PLAYERS), currentClubIds(1000), currentNationIds(1000),
  ]);
  return [
    { url: SITE, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/rankings`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/rankings?kind=under`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/transfers`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/stories`, changeFrequency: "monthly", priority: 0.7 },
    ...STORIES.map((s) => ({ url: `${SITE}/stories/${s.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    ...clubs.map((id) => ({ url: `${SITE}/clubs/${id}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...nations.map((id) => ({ url: `${SITE}/nations/${id}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...players.map((id) => ({ url: `${SITE}/players/${id}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
