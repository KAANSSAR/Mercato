"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader } from "./logo";

// A link to a section of the home page ("/#method"). Already on the home page: a slow
// scroll down to it. Anywhere else: a blank screen with the loader, the home page loads
// behind it, then the loader fades and the content rises into view at that section.

const MIN_LOADER_MS = 900;
const EASE = "cubic-bezier(0.16, 0.8, 0.24, 1)";

function scrollToSection(id: string, smooth: boolean) {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: smooth ? "smooth" : "instant", block: "start" });
  history.replaceState(null, "", `/#${id}`);
  return true;
}

export function SectionLink({ id, className, children }:
    { id: string; className?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [going, setGoing] = useState<number | null>(null); // when the trip started

  // once the home page has rendered behind the loader, jump to the section and reveal
  useEffect(() => {
    if (going == null || pathname !== "/") return;
    const wait = Math.max(0, MIN_LOADER_MS - (Date.now() - going));
    const t = setTimeout(() => {
      scrollToSection(id, false);
      document.querySelector("main")?.animate(
        [{ opacity: 0, transform: "translateY(56px)" }, { opacity: 1, transform: "none" }],
        { duration: 1200, easing: EASE });
      setGoing(null);
    }, wait);
    return () => clearTimeout(t);
  }, [going, pathname, id]);

  function onClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab etc.
    e.preventDefault();
    if (pathname === "/") { scrollToSection(id, true); return; }
    setGoing(Date.now());
    router.push("/", { scroll: false });
  }

  return (
    <>
      <a href={`/#${id}`} onClick={onClick} className={className}>{children}</a>
      {going != null && createPortal(
        <div className="fixed inset-0 z-[90] bg-bg" style={{ animation: "fade 0.25s ease-out both" }}>
          <Loader />
        </div>, document.body)}
    </>
  );
}
