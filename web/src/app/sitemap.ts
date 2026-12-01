import type { MetadataRoute } from "next";
import { currentClubIds, currentNationIds, topPlayerIds } from "@/lib/data";

const SITE = "https://mercato.kanishka-sarkar.com";

/** Every page Google should know about: the main pages, then each current top five player,
 *  club and country. Rebuilt with each deploy and refreshed with the data's own cache. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [players, clubs, nations] = await Promise.all([
    topPlayerIds(10000), currentClubIds(1000), currentNationIds(1000),
  ]);
  return [
    { url: SITE, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/rankings`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/rankings?kind=under`, changeFrequency: "daily", priority: 0.8 },
    ...clubs.map((id) => ({ url: `${SITE}/clubs/${id}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...nations.map((id) => ({ url: `${SITE}/nations/${id}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...players.map((id) => ({ url: `${SITE}/players/${id}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
