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
      <SectionLink id="method" className="nav-link">How it works</SectionLink>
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
      <SectionLink id="method" className="nav-link">How it works</SectionLink>
    </>
  );
}
