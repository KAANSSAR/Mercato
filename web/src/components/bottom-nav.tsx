"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { SearchBox } from "./search-box";
import { SectionLink } from "./section-link";

/** Phones: the header's links as a pill bar floating above the bottom edge, always in reach
 *  of a thumb. The current page is lit, away from home there is a Home button in the
 *  middle, and Search opens a search box just above the bar. */
export function BottomNav() {
  const [searching, setSearching] = useState(false);
  return (
    <>
    {searching && <SearchSheet close={() => setSearching(false)} />}
    <nav aria-label="Main"
      className="fixed inset-x-0 z-40 flex justify-center px-3 sm:hidden"
      style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
      <div className="flex items-stretch gap-0.5 rounded-full border border-line bg-panel/95 p-1 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.7)] backdrop-blur-md">
        <Suspense fallback={<Items path="" kind={null} plain search={() => setSearching(true)} searching={false} />}>
          <Live search={() => setSearching((x) => !x)} searching={searching} close={() => setSearching(false)} />
        </Suspense>
      </div>
    </nav>
    </>
  );
}

function Live({ search, searching, close }: { search: () => void; searching: boolean; close: () => void }) {
  const path = usePathname();
  const kind = useSearchParams().get("kind");
  // a result or link picked: the search box closes
  const [seen, setSeen] = useState(path + kind);
  if (seen !== path + kind) { setSeen(path + kind); if (searching) close(); }
  return <Items path={path} kind={kind} search={search} searching={searching} />;
}

function SearchSheet({ close }: { close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector("input")?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [close]);
  return (
    <>
      <div className="fixed inset-0 z-40 bg-bg/60 backdrop-blur-sm sm:hidden" onClick={close} aria-hidden />
      <div ref={box} className="search-sheet fixed inset-x-3 z-50 sm:hidden">
        <SearchBox placeholder="Search players, clubs, countries" big dropUp />
      </div>
    </>
  );
}

const item = "bottom-nav-item flex min-w-[3.25rem] flex-col items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-1.5 text-[10.5px] font-medium";

function Items({ path, kind, plain, search, searching }:
    { path: string; kind: string | null; plain?: boolean; search: () => void; searching: boolean }) {
  const on = (yes: boolean) => (yes ? "page" : undefined);
  return (
    <>
      <Link href="/rankings" className={item} aria-current={on(path === "/rankings" && kind !== "under")}>
        <Icon d="M4 20V10M10 20V4M16 20v-7M22 20H2" />Rankings
      </Link>
      <Link href="/rankings?kind=under" className={item} aria-current={on(path === "/rankings" && kind === "under")}>
        <Icon d="M6 3h12l4 6-10 12L2 9zM2 9h20M12 21L8 9l4-6 4 6z" />Undervalued
      </Link>
      {/* away from the home page, a home button in the middle */}
      {!plain && path !== "/" && (
        <Link href="/" className={item}>
          <Icon d="M3 10.5L12 3l9 7.5M5 9v11h5v-6h4v6h5V9" />Home
        </Link>
      )}
      {/* the static shell can't read the URL, so it gets a plain link until the page loads */}
      {plain
        ? <Link href="/#method" className={item}>{HELP}How it works</Link>
        : <SectionLink id="method" className={item}>{HELP}How it works</SectionLink>}
      <button type="button" className={item} onClick={search} aria-expanded={searching}
        aria-current={searching ? "page" : undefined}>
        <Icon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" />Search
      </button>
    </>
  );
}

const HELP = <Icon d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
