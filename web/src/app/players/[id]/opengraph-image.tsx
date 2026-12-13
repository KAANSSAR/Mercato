import { ImageResponse } from "next/og";
import { getPlayer } from "@/lib/data";
import { eur, gap, POSITION } from "@/lib/format";
import { C, glow, inline, Mark, OG_SIZE, ogFonts } from "@/og/card";

export const alt = "Mercato player value";
export const size = OG_SIZE;
export const contentType = "image/png";

// Drawing a card is the most expensive thing the site does, and link previews and crawlers
// ask for the same ones again and again: let Vercel's CDN keep each for a week.
const CDN_CACHE = {
  "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
  "CDN-Cache-Control": "public, s-maxage=604800, stale-while-revalidate=604800",
};

// The card a player's link unfurls into: who, what Mercato says he's worth, against the market.
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [p, fonts] = await Promise.all([getPlayer(Number(id)), ogFonts()]);
  if (!p) return fallback(fonts);
  const [photo, crest] = await Promise.all([inline(p.photo), inline(p.clubLogo)]);

  const tint = glow(p.clubColours[0]);
  const tint2 = glow(p.clubColours[1] ?? p.nationColours[0]);
  const g = gap(p.p50, p.tm);
  const up = p.p50 != null && p.tm != null && p.p50 >= p.tm;
  const nameSize = p.name.length > 20 ? 64 : p.name.length > 14 ? 80 : 96;
  const meta = [p.group ? POSITION[p.group] : null, p.age != null ? `${p.age}` : null]
    .filter(Boolean).join("  ·  ");

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: C.bg,
                    color: C.text, fontFamily: "Inter", position: "relative" }}>
        {/* club colours, low behind everything */}
        <div style={{ position: "absolute", left: -260, top: -320, width: 900, height: 900,
                      borderRadius: 9999, background: tint, opacity: 0.16, filter: "blur(120px)" }} />
        <div style={{ position: "absolute", right: -200, bottom: -380, width: 820, height: 820,
                      borderRadius: 9999, background: tint2, opacity: 0.12, filter: "blur(120px)" }} />
        {/* the site's grid */}
        <div style={{ position: "absolute", inset: 0, display: "flex", opacity: 0.35,
                      backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
                      backgroundSize: "70px 70px" }} />
        {/* frame */}
        <div style={{ position: "absolute", inset: 28, display: "flex", borderRadius: 28,
                      border: `1.5px solid ${C.line}` }} />

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between",
                      padding: "64px 0 64px 76px", width: 720 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Mark size={40} />
            <div style={{ fontFamily: "Anybody", fontSize: 30, color: C.accent, letterSpacing: 3 }}>MERCATO</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: "Mono", fontSize: 18, color: C.muted, letterSpacing: 4,
                          textTransform: "uppercase" }}>{meta}</div>
            <div style={{ fontFamily: "Oswald", fontSize: nameSize, lineHeight: 1.02, marginTop: 10,
                          textTransform: "uppercase", letterSpacing: 1 }}>{p.name}</div>
            {p.club && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14,
                            fontSize: 26, color: C.muted }}>
                {crest && <img alt="" src={crest} width={34} height={34} style={{ objectFit: "contain" }} />}
                {p.club}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: "Mono", fontSize: 18, color: C.dim, letterSpacing: 4 }}>MERCATO VALUE</div>
            <div style={{ fontFamily: "Anybody", fontSize: 128, lineHeight: 1, color: C.accent,
                          marginTop: 8, letterSpacing: -2 }}>{eur(p.p50)}</div>
            {p.p10 != null && p.p90 != null && (
              <div style={{ fontFamily: "Mono", fontSize: 20, color: C.muted, marginTop: 14 }}>
                {`likely ${eur(p.p10)} – ${eur(p.p90)}`}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center",
                      justifyContent: "center", width: 480, paddingRight: 40, gap: 30 }}>
          <div style={{ display: "flex", width: 312, height: 312, borderRadius: 9999, padding: 6,
                        background: `linear-gradient(140deg, ${C.accent}, ${tint})` }}>
            <div style={{ display: "flex", width: 300, height: 300, borderRadius: 9999,
                          overflow: "hidden", background: C.panel, alignItems: "center",
                          justifyContent: "center", border: `6px solid ${C.bg}` }}>
              {photo
                ? <img alt="" src={photo} width={288} height={288} style={{ objectFit: "cover", objectPosition: "top" }} />
                : <div style={{ fontFamily: "Oswald", fontSize: 110, color: C.muted }}>
                    {p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}
                  </div>}
            </div>
          </div>

          <div style={{ display: "flex", gap: 14 }}>
            <Stat label="TRANSFERMARKT" value={eur(p.tm)} />
            {p.tm != null && p.p50 != null && (
              <Stat label="VS MARKET" value={g} colour={up ? C.up : C.down} />
            )}
            {p.rating != null && <Stat label="RATING" value={`${Math.round(p.rating)}`} />}
          </div>
        </div>

        <div style={{ position: "absolute", right: 64, bottom: 46, fontFamily: "Mono", fontSize: 17,
                      color: C.dim, letterSpacing: 1 }}>mercato.kanishka-sarkar.com</div>
      </div>
    ),
    { ...size, fonts, headers: CDN_CACHE },
  );
}

function Stat({ label, value, colour = C.text }: { label: string; value: string; colour?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "14px 20px",
                  borderRadius: 18, background: "rgba(22,29,25,0.85)", border: `1.5px solid ${C.line}`,
                  minWidth: 120 }}>
      <div style={{ fontFamily: "Mono", fontSize: 13, color: C.dim, letterSpacing: 2 }}>{label}</div>
      <div style={{ fontFamily: "Oswald", fontSize: 34, color: colour, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function fallback(fonts: Awaited<ReturnType<typeof ogFonts>>) {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: C.bg,
                    alignItems: "center", justifyContent: "center", gap: 24 }}>
        <Mark size={90} />
        <div style={{ fontFamily: "Anybody", fontSize: 110, color: C.accent }}>MERCATO</div>
      </div>
    ),
    { ...size, fonts, headers: CDN_CACHE },
  );
}
