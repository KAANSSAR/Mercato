import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlayerTable } from "@/components/lists";
import { Crest } from "@/components/media";
import { searchClubs, searchPlayers } from "@/lib/data";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <Suspense fallback={<p className="text-muted">Searching…</p>}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").slice(0, 60);
  const [players, clubs] = await Promise.all([searchPlayers(q), searchClubs(q)]);
  return (
    <>
      <p className="label">Search</p>
      <h1 className="display mt-1 text-4xl">{q ? `“${q}”` : "Search"}</h1>
      {q.trim().length < 2 && <p className="mt-4 text-muted">Type at least two letters.</p>}
      {clubs.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {clubs.map((c) => (
            <Link key={c.id} href={`/clubs/${c.id}`} className="chip hover:text-text">
              <Crest src={c.logo} name={c.name} size={16} /> {c.name}
            </Link>
          ))}
        </div>
      )}
      {q.trim().length >= 2 && (
        <section className="card mt-6 p-4 sm:p-6">
          <PlayerTable players={players} />
        </section>
      )}
    </>
  );
}
