"use client";
import { useEffect } from "react";

/** Takes the intro's mark off <html> once it has played, so the overlay never shows again
 * this visit, whatever page the visitor comes back to the home page from. */
export function IntroDone() {
  useEffect(() => {
    const t = setTimeout(() => document.documentElement.classList.remove("intro-play"), 3300);
    return () => clearTimeout(t);
  }, []);
  return null;
}
