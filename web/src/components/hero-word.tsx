"use client";

// MERCATO in Anybody, a variable font with width and weight axes: on load each letter
// springs out from hairline-narrow to full width, one after another; afterwards a letter
// stretches out wider under the pointer. In the site's lime, with a slow sheen across it.
const WORD = "MERCATO";

export function HeroWord() {
  return (
    <h1 aria-label="Mercato" className="hero-word select-none">
      {WORD.split("").map((c, i) => (
        <span key={i} aria-hidden className="hero-letter" style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
          {c}
        </span>
      ))}
    </h1>
  );
}
