"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SectionLink } from "./section-link";

/** The header's links, as pills that light up on hover and on the page you're on. */
export function NavLinks() {
  return (
    <nav className="hidden items-center gap-1 text-sm sm:flex">
      <Suspense fallback={<Plain />}>
        <Live />
      </Suspense>
    </nav>
  );
}

function Plain() {
  return (
    <>
      <Link href="/rankings" className="nav-link">Rankings</Link>
      <Link href="/rankings?kind=under" className="nav-link">Undervalued</Link>
      <Link href="/transfers" className="nav-link">Transfers</Link>
      <Link href="/stories" className="nav-link hidden md:inline-block">Stories</Link>
      <Link href="/twins" className="nav-link hidden xl:inline-block">Twin Finder</Link>
      <Link href="/compare" className="nav-link hidden xl:inline-block">Compare</Link>
      <Link href="/#method" className="nav-link">How it works</Link>
    </>
  );
}

function Live() {
  const path = usePathname();
  const kind = useSearchParams().get("kind");
  const on = (yes: boolean) => (yes ? "page" : undefined);
  return (
    <>
      <Link href="/rankings" className="nav-link" aria-current={on(path === "/rankings" && kind !== "under")}>Rankings</Link>
      <Link href="/rankings?kind=under" className="nav-link" aria-current={on(path === "/rankings" && kind === "under")}>Undervalued</Link>
      <Link href="/transfers" className="nav-link" aria-current={on(path === "/transfers")}>Transfers</Link>
      <Link href="/stories" className="nav-link hidden md:inline-block" aria-current={on(path.startsWith("/stories"))}>Stories</Link>
      <Link href="/twins" className="nav-link hidden xl:inline-block" aria-current={on(path === "/twins")}>Twin Finder</Link>
      <Link href="/compare" className="nav-link hidden xl:inline-block" aria-current={on(path === "/compare")}>Compare</Link>
      <SectionLink id="method" className="nav-link">How it works</SectionLink>
    </>
  );
}
