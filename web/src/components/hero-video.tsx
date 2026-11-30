"use client";
import { useEffect, useRef } from "react";

// The home page's background film: muted, looping, inside the hero frame. Two files of the
// same cut in public/hero: hero-1080.mp4 for wide screens and hero.mp4 (720p) for phones,
// hero-poster.jpg as the first frame. Swap the files to change the film, no code changes.
// Reduced motion or data saver: the still poster.
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const url = window.innerWidth * Math.min(2, window.devicePixelRatio || 1) >= 1600
      ? "/hero/hero-1080.mp4" : "/hero/hero.mp4";
    const off = () => reduced.matches || !!saver;
    // iOS only autoplays a video it can see is muted, and React sets `muted` as a property,
    // not the attribute, so set both before giving it a source
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    const play = () => { if (!off()) v.play().catch(() => {}); };
    const apply = () => {
      if (off()) { v.pause(); return; }
      if (!v.src) v.src = url;
      play();
    };
    apply();
    v.addEventListener("canplay", play, { once: true });
    // if the phone still blocked it (Low Power Mode does), start on the first touch or scroll
    const nudge = () => { if (v.paused) play(); };
    window.addEventListener("touchstart", nudge, { passive: true, once: true });
    window.addEventListener("scroll", nudge, { passive: true, once: true });
    reduced.addEventListener("change", apply);
    // don't spend battery playing it while the tab is hidden
    const vis = () => { if (document.hidden) v.pause(); else if (!off()) v.play().catch(() => {}); };
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("touchstart", nudge);
      window.removeEventListener("scroll", nudge);
      reduced.removeEventListener("change", apply);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return (
    <video ref={ref} className="absolute inset-0 h-full w-full object-cover"
      poster="/hero/hero-poster.jpg" autoPlay muted loop playsInline preload="auto"
      aria-hidden tabIndex={-1} />
  );
}
