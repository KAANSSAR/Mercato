// The home page's moving backdrop, all CSS: club-coloured light drifting, a pitch sliding
// slowly underneath in perspective, and a value line drawing itself upward like a chart.
// Sits behind the hero; switched off for anyone who prefers reduced motion.

const PITCH = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
    <g fill="none" stroke="#f3efe8" stroke-opacity="0.5" stroke-width="1.5">
      <line x1="0" y1="120" x2="480" y2="120"/>
      <circle cx="240" cy="120" r="44"/>
      <circle cx="240" cy="120" r="2.5" fill="#f3efe8"/>
      <line x1="0" y1="0" x2="0" y2="240"/><line x1="480" y1="0" x2="480" y2="240"/>
    </g>
  </svg>`,
);

// a rising random walk, fixed so the server and every visit draw the same line
const LINE = [8, 12, 10, 16, 15, 21, 19, 26, 24, 31, 35, 33, 40, 46, 44, 52, 58, 56, 64, 72]
  .map((v, i, a) => `${(i / (a.length - 1)) * 1000},${300 - v * 3.6}`).join(" ");

export function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="orb orb-a left-[-10%] top-[-20%] h-[520px] w-[520px] bg-[#c8ec50]" />
      <div className="orb orb-b right-[-8%] top-[5%] h-[460px] w-[460px] bg-[#3b82f6]" />
      <div className="orb orb-c bottom-[-25%] left-[30%] h-[420px] w-[420px] bg-[#e0475b]" />

      <div className="absolute inset-x-[-20%] bottom-[-10%] h-[70%] [perspective:700px]">
        <div className="pitch-floor h-full w-full opacity-[0.12] [transform:rotateX(62deg)] [transform-origin:bottom]"
          style={{ backgroundImage: `url("data:image/svg+xml,${PITCH}")`,
                   maskImage: "linear-gradient(to top, #000 20%, transparent)",
                   WebkitMaskImage: "linear-gradient(to top, #000 20%, transparent)" }} />
      </div>

      <svg viewBox="0 0 1000 300" preserveAspectRatio="none"
        className="absolute bottom-[8%] right-0 h-[45%] w-[70%] opacity-60">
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
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-bg" />
    </div>
  );
}
