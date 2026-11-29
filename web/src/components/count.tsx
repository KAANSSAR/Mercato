"use client";
import { useLayoutEffect, useRef, useState } from "react";

// Counts a number up from zero every time it scrolls into view (and resets as it leaves,
// so it plays again next time). Takes the finished text ("€176m", "+22%", "1,763", "0.89")
// and animates just the number inside it, keeping the prefix, suffix, decimals and commas.
// The server renders the final text, so the page reads right without JavaScript and for
// anyone who prefers reduced motion.

const NUM = /^([^]*?)(\d[\d,]*(?:\.\d+)?)([^]*)$/;

function parse(text: string) {
  const m = NUM.exec(text);
  if (!m) return null;
  const raw = m[2];
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  return { pre: m[1], post: m[3], value: Number(raw.replace(/,/g, "")), decimals, commas: raw.includes(",") };
}

function render(p: NonNullable<ReturnType<typeof parse>>, v: number) {
  const n = p.commas
    ? v.toLocaleString("en-GB", { minimumFractionDigits: p.decimals, maximumFractionDigits: p.decimals })
    : v.toFixed(p.decimals);
  return `${p.pre}${n}${p.post}`;
}

const ease = (t: number) => 1 - (1 - t) ** 3;

export function Count({ children, duration = 1200, className }:
    { children: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(children);

  useLayoutEffect(() => {
    const p = parse(children);
    const el = ref.current;
    if (!p || !el || !p.value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setText(children);
      return;
    }
    setText(render(p, 0));
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (!e.isIntersecting) {
        setText(render(p, 0));
        return;
      }
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / duration);
        setText(t < 1 ? render(p, p.value * ease(t)) : children);
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [children, duration]);

  return <span ref={ref} className={className}>{text}</span>;
}
