"use client";
import { useEffect, useRef, useState } from "react";

/** Whether an element is on screen right now: true as it scrolls in, false again as it
 * leaves, so an animation can replay every time. With reduced motion the global CSS
 * switches transitions off, so things simply appear. */
export function useInView<T extends Element>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, inView };
}

export const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)";
