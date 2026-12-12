import { getStatus } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { HoverMark } from "./hover-mark";
import { LogoLink } from "./logo-link";
import { NavLinks } from "./nav-links";
import { SearchBox } from "./search-box";

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="relative mx-auto flex max-w-6xl items-center justify-center gap-6 px-4 py-3 sm:justify-start sm:px-5">
        <LogoLink className="logo-link display flex shrink-0 items-center gap-2 text-2xl tracking-wide">
          <HoverMark size={26} />
          Mercato
        </LogoLink>
        <NavLinks />
        {/* phones search from the bottom bar instead */}
        <div className="ml-auto hidden w-full min-w-0 max-w-sm sm:block">
          <SearchBox shortcut />
        </div>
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
          Images: API-Football. Match data: Bzzoiro Sports Data. League and club ratings: Global Football Rankings.
          <br />
          Market values for comparison: Transfermarkt. Ask to remove an image any time.
        </p>
      </div>
    </footer>
  );
}
