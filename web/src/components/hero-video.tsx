"use client";
import { useEffect, useRef, useState } from "react";

// The home page's background film: muted, looping, inside the hero frame. Two files of the
// same cut in public/hero: hero-1080.mp4 for wide screens and hero.mp4 (720p) for phones,
// hero-poster.jpg as the first frame, and cuts.json listing when each cut happens so the
// angled shards can sweep across on every cut. Swap the files (and cuts.json) to change the
// film. Reduced motion or data saver: the still poster, no shards.
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [wipe, setWipe] = useState(0); // bumps on every cut, restarting the shard sweep

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const url = window.innerWidth * Math.min(2, window.devicePixelRatio || 1) >= 1600
      ? "/hero/hero-1080.mp4" : "/hero/hero.mp4";
    const off = () => reduced.matches || !!saver;
    const apply = () => {
      if (off()) { v.pause(); return; }
      if (!v.src) v.src = url;
      v.play().catch(() => {});
    };
    apply();
    reduced.addEventListener("change", apply);
    const vis = () => { if (document.hidden) v.pause(); else if (!off()) v.play().catch(() => {}); };
    document.addEventListener("visibilitychange", vis);

    // fire a shard sweep as the film crosses each cut (lead it slightly, so the shards
    // cover the crossfade rather than trail it)
    let cuts: number[] = [];
    fetch("/hero/cuts.json").then((r) => r.json()).then((j) => { cuts = j.cuts ?? []; }).catch(() => {});
    let raf = 0, last = 0;
    const LEAD = 0.25;
    const tick = () => {
      const t = v.currentTime;
      if (!v.paused && cuts.length) {
        const hit = t < last
          ? cuts.some((c) => c - LEAD > last || c - LEAD <= t)   // looped round
          : cuts.some((c) => c - LEAD > last && c - LEAD <= t);
        if (hit) setWipe((w) => w + 1);
      }
      last = t;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      reduced.removeEventListener("change", apply);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return (
    <>
      <video ref={ref} className="absolute inset-0 h-full w-full object-cover"
        poster="/hero/hero-poster.jpg" autoPlay muted loop playsInline preload="auto"
        aria-hidden tabIndex={-1} />
      {wipe > 0 && (
        <div key={wipe} aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          <span className="shard shard-1" />
          <span className="shard shard-2" />
          <span className="shard shard-3" />
        </div>
      )}
    </>
  );
}
