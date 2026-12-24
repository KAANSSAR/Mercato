/* eslint-disable @next/next/no-img-element -- next/og draws plain <img>, not next/image */
import { getPlayer, type View } from "@/lib/data";
import { stepText } from "@/lib/explain";
import { eur, gap, POSITION } from "@/lib/format";
import { C, glow, inline } from "@/og/card";
import { Initials, Kicker, portrait, signed, Stat } from "@/og/portrait";

// A player's page as one image to post: who, what he's worth and how Mercato got there.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view: View = new URL(req.url).searchParams.get("view") === "performance" ? "performance" : "transfer";
  const p = await getPlayer(Number(id), view);
  if (!p) return new Response("Not found", { status: 404 });
  const [photo, crest] = await Promise.all([inline(p.photo), inline(p.clubLogo)]);
  const ring = glow(p.clubColours[0]);
  const up = p.p50 != null && p.tm != null && p.p50 >= p.tm;
  const ctx = { age: p.age, league: p.league, club: p.club, group: p.group, contractUntil: p.contractUntil };
  const steps = (p.breakdown?.steps ?? []).filter(([, x]) => Math.abs(x) >= 50_000);
  const meta = [p.subPosition ?? (p.group ? POSITION[p.group] : null), p.age != null ? `${p.age}` : null, p.nation]
    .filter(Boolean).join("  ·  ");
  const nameSize = p.name.length > 20 ? 64 : p.name.length > 14 ? 80 : 96;

  return portrait([p.clubColours[0], p.clubColours[1] ?? p.nationColours[0]], (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
        <div style={{ display: "flex", width: 200, height: 200, borderRadius: 9999, padding: 6, flexShrink: 0,
                      background: `linear-gradient(140deg, ${C.accent}, ${ring})` }}>
          <div style={{ display: "flex", width: 188, height: 188, borderRadius: 9999, overflow: "hidden",
                        background: C.panel, alignItems: "center", justifyContent: "center",
                        border: `6px solid ${C.bg}` }}>
            {photo
              ? <img alt="" src={photo} width={176} height={176} style={{ objectFit: "cover", objectPosition: "top" }} />
              : <Initials name={p.name} size={84} />}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flexShrink: 1 }}>
          <Kicker>{meta}</Kicker>
          <div style={{ display: "flex", fontFamily: "Oswald", fontSize: nameSize, lineHeight: 1.02, marginTop: 10,
                        textTransform: "uppercase" }}>{p.name}</div>
          {p.club && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, fontSize: 26, color: C.muted }}>
              {crest && <img alt="" src={crest} width={32} height={32} style={{ objectFit: "contain" }} />}
              {p.club}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
        <Kicker>{view === "performance" ? "Performance value" : "Mercato transfer value"}</Kicker>
        <div style={{ display: "flex", alignItems: "baseline", gap: 24, marginTop: 6 }}>
          <div style={{ display: "flex", fontFamily: "Anybody", fontSize: 116, lineHeight: 1, color: C.accent,
                        letterSpacing: -2 }}>{eur(p.p50)}</div>
          {p.p10 != null && p.p90 != null && (
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 22, color: C.muted }}>
              {`likely ${eur(p.p10)} – ${eur(p.p90)}`}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 16, marginTop: 24 }}>
        <Stat label="TRANSFERMARKT" value={eur(p.tm)} />
        <Stat label="VS MARKET" value={p.tm != null && p.p50 != null ? gap(p.p50, p.tm) : "–"}
          colour={p.tm == null ? C.text : up ? C.up : C.down} />
        <Stat label="RATING" value={p.rating != null ? `${Math.round(p.rating)}` : "–"} />
      </div>

      {p.breakdown && (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 28, padding: "22px 30px",
                      borderRadius: 22, background: "rgba(22,29,25,0.85)", border: `1.5px solid ${C.line}` }}>
          <Kicker>How Mercato got there</Kicker>
          <Row label="A typical regular in his line" value={eur(p.breakdown.start)} colour={C.muted} />
          {steps.slice(0, 11).map(([k, x]) => (
            <Row key={k} label={stepText(k, ctx).label} value={signed(x)} colour={x >= 0 ? C.up : C.down} />
          ))}
          <div style={{ display: "flex", height: 1.5, background: C.line, marginTop: 12 }} />
          <Row label="His value" value={eur(p.breakdown.end)} colour={C.accent} strong />
        </div>
      )}
    </div>
  ));
}

function Row({ label, value, colour, strong = false }: { label: string; value: string; colour: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 9,
                  fontSize: strong ? 26 : 22 }}>
      <div style={{ display: "flex", color: strong ? C.text : C.muted }}>{label}</div>
      <div style={{ display: "flex", fontFamily: "Mono", color: colour }}>{value}</div>
    </div>
  );
}
