import { type NextRequest } from "next/server";
import { searchClubs, searchNations, searchPlayers } from "@/lib/data";
import { LEAGUE, POSITION } from "@/lib/format";

// Typeahead for the search box: players, clubs and countries in one list, each labelled.
// Reads go through the same cached queries as the search page, server-side only.

export type Hit = {
  kind: "player" | "club" | "country";
  id: number;
  name: string;
  href: string;
  sub: string;
  image: string | null;
  flag: string | null;
  colours: [string | null, string | null];
};

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 60);
  if (q.trim().length < 2) return Response.json({ hits: [] });
  const [players, clubs, nations] = await Promise.all([
    searchPlayers(q, 8), searchClubs(q, 5), searchNations(q, 3),
  ]);
  const hits: Hit[] = [
    ...clubs.map((c): Hit => ({
      kind: "club", id: c.id, name: c.name, href: `/clubs/${c.id}`,
      sub: c.league ? LEAGUE[c.league] ?? c.league : "Club", image: c.logo, flag: null,
      colours: c.colours,
    })),
    ...nations.map((n): Hit => ({
      kind: "country", id: n.id, name: n.name, href: `/nations/${n.id}`, sub: "National team",
      image: null, flag: n.flag, colours: n.colours,
    })),
    ...players.map((p): Hit => ({
      kind: "player", id: p.id, name: p.name, href: `/players/${p.id}`,
      sub: [p.club, p.group ? POSITION[p.group] : null].filter(Boolean).join(" · "),
      image: p.photo, flag: p.flag, colours: [null, null],
    })),
  ];
  return Response.json({ hits }, { headers: { "Cache-Control": "public, max-age=300" } });
}
