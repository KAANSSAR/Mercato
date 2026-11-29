"use client";
import { useEffect, useRef } from "react";

// The home page's background film: muted, looping, behind the headline. Two files of the
// same cut in public/hero: hero-1080.mp4 for wide screens and hero.mp4 (720p) for phones
// and small windows, with hero-poster.jpg as the first frame. Swap them to change the film,
// no code changes. Anyone who prefers reduced motion, or has data saver on, gets the
// still poster instead of the video.
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    // the sharper file only where it shows: a wide window, or a dense screen that's wide enough
    const url = window.innerWidth * Math.min(2, window.devicePixelRatio || 1) >= 1600
      ? "/hero/hero-1080.mp4" : "/hero/hero.mp4";
    const apply = () => {
      const off = reduced.matches || !!saver;
      if (!ref.current) return;
      if (off) ref.current.pause();
      else {
        if (!ref.current.src) ref.current.src = url;
        ref.current.play().catch(() => {});
      }
    };
    apply();
    reduced.addEventListener("change", apply);
    // don't spend battery playing it while the tab is hidden
    const vis = () => { if (document.hidden) ref.current?.pause(); else if (!reduced.matches && !saver) ref.current?.play().catch(() => {}); };
    document.addEventListener("visibilitychange", vis);
    return () => { reduced.removeEventListener("change", apply); document.removeEventListener("visibilitychange", vis); };
  }, []);

  return (
    <video ref={ref} className="absolute inset-0 h-full w-full object-cover"
      poster="/hero/hero-poster.jpg"
      autoPlay muted loop playsInline preload="auto" aria-hidden tabIndex={-1} />
  );
}
