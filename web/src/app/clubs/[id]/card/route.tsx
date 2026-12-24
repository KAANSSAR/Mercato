/* eslint-disable @next/next/no-img-element -- next/og draws plain <img>, not next/image */
import { getClub, getSquad } from "@/lib/data";
import { eur, gap, LEAGUE, LINE_OF, POSITION } from "@/lib/format";
import { C, inline } from "@/og/card";
import { Initials, Kicker, portrait, Stat } from "@/og/portrait";

// A club's page as one image to post: squad value against the market, and its most valuable
// players.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [club, squad] = await Promise.all([getClub(Number(id)), getSquad(Number(id))]);
  if (!club) return new Response("Not found", { status: 404 });
  const total = squad.reduce((s, p) => s + (p.p50 ?? 0), 0);
  const totalTm = squad.reduce((s, p) => s + (p.tm ?? 0), 0);
  const top = squad.filter((p) => p.p50 != null).slice(0, 7);
  const [crest, ...photos] = await Promise.all([inline(club.logo), ...top.map((p) => inline(p.photo))]);
  const max = Math.max(...top.map((p) => p.p50 ?? 0), 1);
  const ages = squad.filter((p) => p.age != null).map((p) => p.age!);
  const avgAge = ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null;
  const above = squad.filter((p) => p.p50 != null && p.tm != null && p.p50 > p.tm).length;
  const byLine = (l: string) => squad.filter((p) => p.group && LINE_OF[p.group] === l).reduce((s, p) => s + (p.p50 ?? 0), 0);
  const nameSize = club.name.length > 20 ? 68 : club.name.length > 13 ? 84 : 100;

  return portrait(club.colours, (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
        {crest && <img alt="" src={crest} width={150} height={150} style={{ objectFit: "contain" }} />}
        <div style={{ display: "flex", flexDirection: "column", flexShrink: 1 }}>
          <Kicker>{club.league ? LEAGUE[club.league] ?? club.league : "Club"}</Kicker>
          <div style={{ display: "flex", fontFamily: "Oswald", fontSize: nameSize, lineHeight: 1.02, marginTop: 8,
                        textTransform: "uppercase" }}>{club.name}</div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
        <Kicker>Squad value, by Mercato</Kicker>
        <div style={{ display: "flex", fontFamily: "Anybody", fontSize: 124, lineHeight: 1, color: C.accent,
                      letterSpacing: -2, marginTop: 6 }}>{eur(total)}</div>
      </div>

      <div style={{ display: "flex", gap: 16, marginTop: 28 }}>
        <Stat label="TRANSFERMARKT" value={eur(totalTm)} />
        <Stat label="VS MARKET" value={totalTm ? gap(total, totalTm) : "–"}
          colour={!totalTm ? C.text : total >= totalTm ? C.up : C.down} />
        <Stat label="WORLD RANK" value={club.gfrRank ? `#${club.gfrRank}` : "–"} />
      </div>

      <div style={{ display: "flex", marginTop: 16, padding: "16px 8px", borderRadius: 18,
                    background: "rgba(22,29,25,0.85)", border: `1.5px solid ${C.line}` }}>
        {[
          ["PLAYERS", `${squad.length}`],
          ["AVG AGE", avgAge != null ? avgAge.toFixed(1) : "–"],
          ["ABOVE TM", `${above}`],
          ["ATTACK", eur(byLine("ATT"))],
          ["MIDFIELD", eur(byLine("MID"))],
          ["DEFENCE", eur(byLine("DEF") + byLine("GK"))],
        ].map(([k, v]) => (
          <div key={k} style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, padding: "0 14px" }}>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 13, color: C.dim, letterSpacing: 1.5 }}>{k}</div>
            <div style={{ display: "flex", fontSize: 24, fontWeight: 600, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 16, padding: "22px 30px",
                    borderRadius: 22, background: "rgba(22,29,25,0.85)", border: `1.5px solid ${C.line}` }}>
        <Kicker>Most valuable players</Kicker>
        {top.map((p, i) => (
          <div key={p.id} style={{ display: "flex", alignItems: "center", marginTop: 10 }}>
            <div style={{ display: "flex", width: 56, height: 56, borderRadius: 9999, overflow: "hidden", flexShrink: 0,
                          background: C.panel, alignItems: "center", justifyContent: "center",
                          border: `1.5px solid ${C.line}` }}>
              {photos[i]
                ? <img alt="" src={photos[i]!} width={56} height={56} style={{ objectFit: "cover", objectPosition: "top" }} />
                : <Initials name={p.name} size={22} />}
            </div>
            <div style={{ display: "flex", flexDirection: "column", width: 390, marginLeft: 18, flexShrink: 0 }}>
              <div style={{ display: "flex", fontSize: 27, fontWeight: 600 }}>{p.name}</div>
              <div style={{ display: "flex", fontSize: 18, color: C.dim }}>
                {[p.group ? POSITION[p.group] : null, p.age != null ? `${p.age}` : null].filter(Boolean).join(" · ")}
              </div>
            </div>
            <div style={{ display: "flex", width: 220, height: 12, borderRadius: 6, background: C.line, flexShrink: 0 }}>
              <div style={{ display: "flex", width: Math.max(12, ((p.p50 ?? 0) / max) * 220), borderRadius: 6,
                            background: C.accent }} />
            </div>
            <div style={{ display: "flex", flexGrow: 1, justifyContent: "flex-end", fontFamily: "Mono", fontSize: 26 }}>
              {eur(p.p50)}
            </div>
          </div>
        ))}
      </div>
    </div>
  ));
}
