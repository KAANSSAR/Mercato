import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { C, glow, Mark, ogFonts } from "@/og/card";

// Portrait share images (1080x1350, for Instagram and LinkedIn posts) for player and club
// pages: the same look as the link cards, taller. next/og only does flexbox, so every box
// with more than one child says display: flex.

export const PORTRAIT = { width: 1080, height: 1350 };

export const CDN_CACHE = {
  "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
  "CDN-Cache-Control": "public, s-maxage=604800, stale-while-revalidate=604800",
};

export function signed(x: number) {
  if (Math.abs(x) < 50_000) return "±€0m";
  const a = Math.abs(x);
  const s = a >= 1e8 ? `€${Math.round(a / 1e6)}m` : a >= 1e6 ? `€${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "")}m` : `€${Math.round(a / 1e3)}k`;
  return `${x > 0 ? "+" : "−"}${s}`;
}

export function Kicker({ children, colour = C.dim }: { children: ReactNode; colour?: string }) {
  return (
    <div style={{ display: "flex", fontFamily: "Mono", fontSize: 20, letterSpacing: 4,
                  textTransform: "uppercase", color: colour }}>{children}</div>
  );
}

export function Stat({ label, value, colour = C.text }: { label: string; value: string; colour?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, padding: "18px 22px",
                  borderRadius: 18, background: "rgba(22,29,25,0.85)", border: `1.5px solid ${C.line}` }}>
      <div style={{ display: "flex", fontFamily: "Mono", fontSize: 15, color: C.dim, letterSpacing: 2 }}>{label}</div>
      <div style={{ display: "flex", fontFamily: "Oswald", fontSize: 40, color: colour, marginTop: 6 }}>{value}</div>
    </div>
  );
}

/** Background glow in the club's colours, the frame, the logo up top and the site at the foot. */
export async function portrait(colours: (string | null)[], body: ReactNode) {
  const tint = glow(colours[0]);
  const tint2 = glow(colours[1]);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: C.bg, color: C.text,
                    fontFamily: "Inter", position: "relative" }}>
        <div style={{ position: "absolute", left: -300, top: -340, width: 1000, height: 1000,
                      borderRadius: 9999, background: tint, opacity: 0.16, filter: "blur(130px)" }} />
        <div style={{ position: "absolute", right: -300, bottom: -420, width: 900, height: 900,
                      borderRadius: 9999, background: tint2, opacity: 0.1, filter: "blur(130px)" }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", opacity: 0.3,
                      backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
                      backgroundSize: "72px 72px" }} />
        <div style={{ position: "absolute", inset: 28, display: "flex", borderRadius: 30,
                      border: `1.5px solid ${C.line}` }} />
        <div style={{ display: "flex", flexDirection: "column", width: "100%", padding: "64px 72px 56px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Mark size={38} />
            <div style={{ display: "flex", fontFamily: "Anybody", fontSize: 28, color: C.accent, letterSpacing: 3 }}>MERCATO</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, marginTop: 36 }}>{body}</div>
          <div style={{ display: "flex", justifyContent: "flex-end", fontFamily: "Mono", fontSize: 18,
                        color: C.dim, letterSpacing: 1 }}>mercato.kanishka-sarkar.com</div>
        </div>
      </div>
    ),
    { ...PORTRAIT, fonts: await ogFonts(), headers: CDN_CACHE },
  );
}

export function Initials({ name, size }: { name: string; size: number }) {
  return (
    <div style={{ display: "flex", fontFamily: "Oswald", fontSize: size, color: C.muted }}>
      {name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}
    </div>
  );
}
