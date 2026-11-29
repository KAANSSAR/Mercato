import Link from "next/link";
import { getStatus } from "@/lib/data";
import { shortDate } from "@/lib/format";

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3">
        <Link href="/" className="display text-2xl tracking-wide">
          Mercato<span className="text-accent">.</span>
        </Link>
        <nav className="hidden gap-5 text-sm text-muted sm:flex">
          <Link href="/rankings" className="hover:text-text">Rankings</Link>
          <Link href="/rankings?kind=under" className="hover:text-text">Undervalued</Link>
          <Link href="/#method" className="hover:text-text">How it works</Link>
        </nav>
        <form action="/search" className="ml-auto w-full max-w-xs">
          <input name="q" type="search" placeholder="Search players or clubs" aria-label="Search"
            className="w-full rounded-full border border-line bg-panel px-4 py-2 text-sm text-text placeholder:text-dim focus:border-accent focus:outline-none" />
        </form>
      </div>
    </header>
  );
}

/** The live status contract (web/README.md): when live updates are off, say so on every
 * page and date the stats. Reads fail closed. */
export async function LiveBanner() {
  const s = await getStatus();
  if (s.live) return null;
  return (
    <div className="border-b border-line bg-panel-2">
      <p className="mx-auto max-w-6xl px-5 py-2 text-sm text-muted">
        {s.reason ?? "Live match updates are paused."}
        {s.lastUpdate && <> Stats as of {shortDate(s.lastUpdate)}.</>}
      </p>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-dim sm:flex-row sm:justify-between">
        <p>
          <span className="display mr-2 text-sm text-muted">Mercato</span>
          Fair values for every player in Europe&apos;s top five leagues. Built by Kanishka Sarkar.
        </p>
        <p className="sm:text-right">
          Images: API-Football. League and club ratings: Global Football Rankings.
          <br />
          Market values for comparison: Transfermarkt. Ask to remove an image any time.
        </p>
      </div>
    </footer>
  );
}
