import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";

// Post-ready images for the data stories: 1080x1350 (Instagram and LinkedIn portrait), in the
// site's colours and type. Built with next/og, which only does flexbox, so every box that
// holds more than one child says display: flex.

export const C = {
  bg: "#0f1412", panel: "#161d19", panel2: "#1c2520", line: "#27312b", text: "#f3efe8",
  muted: "#a9afaa", dim: "#79807b", accent: "#c8ec50", up: "#7bd88f", down: "#f0875f",
};
export const W = 1080;
export const H = 1350;

async function fonts() {
  const f = (name: string) => readFile(join(process.cwd(), "src/og/fonts", name));
  const [o, oe, m, me] = await Promise.all([
    f("oswald-latin-700-normal.woff"), f("oswald-latin-ext-700-normal.woff"),
    f("jetbrains-mono-latin-500-normal.woff"), f("jetbrains-mono-latin-ext-500-normal.woff"),
  ]);
  return [
    { name: "Oswald", data: o, weight: 700 as const, style: "normal" as const },
    { name: "Oswald", data: oe, weight: 700 as const, style: "normal" as const },
    { name: "Mono", data: m, weight: 500 as const, style: "normal" as const },
    { name: "Mono", data: me, weight: 500 as const, style: "normal" as const },
  ];
}

export function Label({ children, colour = C.dim, size = 22 }:
    { children: ReactNode; colour?: string; size?: number }) {
  return (
    <div style={{ display: "flex", fontFamily: "Mono", fontSize: size, letterSpacing: 4,
                  textTransform: "uppercase", color: colour }}>
      {children}
    </div>
  );
}

/** The frame every card shares: kicker, headline, the body, and the site at the foot. */
export async function storyCard({ kicker, title, body, foot }:
    { kicker: string; title: string; body: ReactNode; foot: string }) {
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", background: C.bg,
                    color: C.text, padding: "72px 72px 56px", fontFamily: "Mono" }}>
        <Label colour={C.accent}>{kicker}</Label>
        <div style={{ display: "flex", fontFamily: "Oswald", fontSize: 84, lineHeight: 0.95,
                      textTransform: "uppercase", marginTop: 18 }}>
          {title}
        </div>
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, marginTop: 44 }}>
          {body}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end",
                      borderTop: `2px solid ${C.line}`, paddingTop: 24, marginTop: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 700 }}>
            <div style={{ display: "flex", fontSize: 19, color: C.dim, lineHeight: 1.4 }}>{foot}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", fontFamily: "Oswald", fontSize: 40, textTransform: "uppercase" }}>
              Mercato
            </div>
            <div style={{ display: "flex", width: 12, height: 12, borderRadius: 6,
                          background: C.accent, marginLeft: 10, marginTop: 12 }} />
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await fonts(),
      headers: { "cache-control": "public, max-age=86400" } },
  );
}
