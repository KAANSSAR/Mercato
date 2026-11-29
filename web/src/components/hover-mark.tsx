"use client";
import { useEffect, useRef } from "react";

// The header logo: the lime M at rest; on hover it breaks into the candles, jostles, and
// swings back into the M (the loader's move, once, in reverse order).
type Seg = [[number, number], [number, number]];
const M: Seg[] = [[[12, 50], [12, 25]], [[12, 25], [31, 42]], [[50, 15], [31, 42]], [[50, 50], [50, 15]]];
const X = [18, 27, 36, 45];
const bars = (h: number[]): Seg[] => X.map((x, i) => [[x, 50], [x, 50 - h[i]]]);
const STATES = [M, bars([14, 24, 10, 30]), bars([26, 12, 22, 18]), bars([10, 30, 16, 26]), M];
const TIMES = "0;0.22;0.42;0.62;1";
const SPLINES = "0.7 0 0.2 1;0.7 0 0.2 1;0.7 0 0.2 1;0.7 0 0.2 1";

export function HoverMark({ size = 26 }: { size?: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const busy = useRef(false);
  function play() {
    if (busy.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    busy.current = true;
    svg.current?.querySelectorAll("animate").forEach((a) => (a as SVGAnimationElement).beginElement());
    setTimeout(() => { busy.current = false; }, 1100);
  }
  // hovering anywhere on the logo link (the M or the word) plays it
  useEffect(() => {
    const link = svg.current?.closest("a");
    link?.addEventListener("pointerenter", play);
    return () => link?.removeEventListener("pointerenter", play);
  });
  return (
    <svg ref={svg} viewBox="8 11 46 43" width={size} height={size * 43 / 46} aria-hidden
      style={{ overflow: "visible" }}>
      {M.map((s, i) => (
        <line key={i} x1={s[0][0]} y1={s[0][1]} x2={s[1][0]} y2={s[1][1]}
          stroke="var(--accent)" strokeWidth="7" strokeLinecap="round">
          {(["x1", "y1", "x2", "y2"] as const).map((a, j) => (
            <animate key={a} attributeName={a} values={STATES.map((st) => st[i][j >> 1][j & 1]).join(";")}
              keyTimes={TIMES} calcMode="spline" keySplines={SPLINES} dur="1s" begin="indefinite" fill="freeze" />
          ))}
        </line>
      ))}
    </svg>
  );
}
