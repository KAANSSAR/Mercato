import type { Metadata } from "next";
import { Loader } from "@/components/logo";
import Link from "next/link";
import { Suspense } from "react";
import { PlayerTable } from "@/components/lists";
import { Crest } from "@/components/media";
import { searchClubs, searchNations, searchPlayers, type TeamHit } from "@/lib/data";
import { LEAGUE } from "@/lib/format";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <Suspense fallback={<Loader label="Searching" />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").slice(0, 60);
  const [players, clubs, nations] = await Promise.all([searchPlayers(q), searchClubs(q), searchNations(q)]);
  const long = q.trim().length >= 2;
  return (
    <div className="rise">
      <p className="label">Search</p>
      <h1 className="display mt-1 text-4xl">{q ? `“${q}”` : "Search"}</h1>
      {!long && <p className="mt-4 text-muted">Type at least two letters.</p>}
      {(clubs.length > 0 || nations.length > 0) && (
        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clubs.map((c) => <TeamCard key={`c${c.id}`} t={c} kind="Club" href={`/clubs/${c.id}`} />)}
          {nations.map((n) => <TeamCard key={`n${n.id}`} t={n} kind="Country" href={`/nations/${n.id}`} />)}
        </section>
      )}
      {long && (
        <section className="card mt-6 p-4 sm:p-6">
          <p className="label mb-2">Players</p>
          <PlayerTable players={players} />
        </section>
      )}
    </div>
  );
}

function TeamCard({ t, kind, href }: { t: TeamHit; kind: string; href: string }) {
  return (
    <Link href={href} className="card flex items-center gap-3 p-3 transition hover:border-dim">
      {t.flag
        ? <span className={`fi fi-${t.flag} fis flag-round`} style={{ width: 36, height: 36 }} aria-hidden />
        : <Crest src={t.logo} name={t.name} size={36} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{t.name}</span>
        <span className="block truncate text-xs text-muted">
          {t.league ? LEAGUE[t.league] ?? t.league : kind === "Country" ? "National team" : ""}
        </span>
      </span>
      <span className="label text-[0.62rem]">{kind}</span>
    </Link>
  );
}
