"use client";
import { useEffect, useState } from "react";
import { scrollToTop } from "@/lib/scroll-top";

/** A round arrow button that appears once you've scrolled a screen down and glides back
 *  to the top. On phones it sits above the bottom bar. */
export function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > window.innerHeight * 0.8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button type="button" onClick={scrollToTop} aria-label="Back to top" tabIndex={show ? 0 : -1}
      className={`to-top fixed right-4 z-40 grid h-11 w-11 place-items-center rounded-full border border-line bg-panel/95 text-muted shadow-[0_10px_28px_-10px_rgb(0_0_0/0.7)] backdrop-blur-md transition-all duration-300 hover:border-accent hover:text-accent active:scale-90 sm:right-6 ${show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
    </button>
  );
}
