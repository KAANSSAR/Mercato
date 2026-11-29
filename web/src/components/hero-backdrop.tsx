// The home page's moving backdrop: a looping film of close-ups (HeroVideo), darkened on
// the left so the headline reads, with club-coloured light drifting over it and a value
// line drawing itself upward like a chart. Motion is off for anyone who prefers it off.
import { HeroVideo } from "./hero-video";

// a rising random walk, fixed so the server and every visit draw the same line
const LINE = [8, 12, 10, 16, 15, 21, 19, 26, 24, 31, 35, 33, 40, 46, 44, 52, 58, 56, 64, 72]
  .map((v, i, a) => `${(i / (a.length - 1)) * 1000},${300 - v * 3.6}`).join(" ");

export function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <HeroVideo />
      {/* darken for the headline: heavy on the left, lighter on the right, a touch overall */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--bg)_0%,rgb(15_20_18/0.82)_38%,rgb(15_20_18/0.45)_70%,rgb(15_20_18/0.35)_100%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(15_20_18/0.55),transparent_25%)]" />
      <div className="orb orb-a left-[-10%] top-[-20%] h-[520px] w-[520px] bg-[#c8ec50] !opacity-20" />
      <div className="orb orb-c bottom-[-25%] left-[30%] h-[420px] w-[420px] bg-[#e0475b] !opacity-15" />

      <svg viewBox="0 0 1000 300" preserveAspectRatio="none"
        className="absolute bottom-[8%] right-0 h-[45%] w-[70%] opacity-40">
        <defs>
          <linearGradient id="hero-line" x1="0" x2="1">
            <stop offset="0" stopColor="#c8ec50" stopOpacity="0" />
            <stop offset="1" stopColor="#c8ec50" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <polyline points={LINE} fill="none" stroke="url(#hero-line)" strokeWidth="2.5"
          vectorEffect="non-scaling-stroke" strokeLinejoin="round"
          className="draw-line" style={{ ["--len" as string]: 1400 }} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-bg" />
    </div>
  );
}
