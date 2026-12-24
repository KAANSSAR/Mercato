/* eslint-disable @next/next/no-img-element -- next/og draws plain <img>, not next/image */
import type { ReactNode } from "react";
import { axesFor } from "@/lib/components";
import { getMatchLog, getMatchSeasons, getPlayer, type View } from "@/lib/data";
import { stepText } from "@/lib/explain";
import { eur, gap, LEAGUE, POSITION, shortDate } from "@/lib/format";
import { C, glow, inline } from "@/og/card";
import { Initials, Kicker, portrait, signed } from "@/og/portrait";

const PANEL = { borderRadius: 20, background: "rgba(22,29,25,0.85)", border: `1.5px solid ${C.line}` };

// A player's page as one image to post: who he is, what he's worth against the market, his
// season, what his rating is made of and how Mercato got to his value.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  const view: View = new URL(req.url).searchParams.get("view") === "performance" ? "performance" : "transfer";
  const [p, seasons] = await Promise.all([getPlayer(pid, view), getMatchSeasons(pid)]);
  if (!p) return new Response("Not found", { status: 404 });
  const season = seasons[0];
  const [photo, crest, log] = await Promise.all([
    inline(p.photo), inline(p.clubLogo), season != null ? getMatchLog(pid, season) : Promise.resolve([]),
  ]);

  const ring = glow(p.clubColours[0]);
  const up = p.p50 != null && p.tm != null && p.p50 >= p.tm;
  const ctx = { age: p.age, league: p.league, club: p.club, group: p.group, contractUntil: p.contractUntil };
  const steps = (p.breakdown?.steps ?? []).filter(([, x]) => Math.abs(x) >= 50_000);
  const axes = axesFor(p.components, p.group).filter((a) => a.key !== "expert");
  const played = log.filter((m) => m.minutes > 0);
  const rated = played.filter((m) => m.rating != null);
  const avg = rated.length ? rated.reduce((s, m) => s + (m.rating ?? 0), 0) / rated.length : null;
  const sum = (k: "goals" | "assists" | "minutes") => played.reduce((s, m) => s + m[k], 0);
  const nameSize = p.name.length > 20 ? 56 : p.name.length > 14 ? 68 : 80;
  const meta = [p.subPosition ?? (p.group ? POSITION[p.group] : null), p.nation].filter(Boolean).join("  ·  ");

  return portrait([p.clubColours[0], p.clubColours[1] ?? p.nationColours[0]], (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
      {/* who */}
      <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
        <div style={{ display: "flex", width: 168, height: 168, borderRadius: 9999, padding: 5, flexShrink: 0,
                      background: `linear-gradient(140deg, ${C.accent}, ${ring})` }}>
          <div style={{ display: "flex", width: 158, height: 158, borderRadius: 9999, overflow: "hidden",
                        background: C.panel, alignItems: "center", justifyContent: "center",
                        border: `5px solid ${C.bg}` }}>
            {photo
              ? <img alt="" src={photo} width={148} height={148} style={{ objectFit: "cover", objectPosition: "top" }} />
              : <Initials name={p.name} size={64} />}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flexShrink: 1 }}>
          <Kicker>{meta}</Kicker>
          <div style={{ display: "flex", fontFamily: "Oswald", fontSize: nameSize, lineHeight: 1.02, marginTop: 8,
                        textTransform: "uppercase" }}>{p.name}</div>
          {p.club && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, fontSize: 24, color: C.muted }}>
              {crest && <img alt="" src={crest} width={28} height={28} style={{ objectFit: "contain" }} />}
              {p.club}
            </div>
          )}
        </div>
      </div>

      {/* value */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 30 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <Kicker>{view === "performance" ? "Performance value" : "Mercato transfer value"}</Kicker>
          <div style={{ display: "flex", fontFamily: "Anybody", fontSize: 104, lineHeight: 1, color: C.accent,
                        letterSpacing: -2, marginTop: 6 }}>{eur(p.p50)}</div>
          {p.p10 != null && p.p90 != null && (
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 19, color: C.muted, marginTop: 8 }}>
              {`likely ${eur(p.p10)} – ${eur(p.p90)}`}
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Box label="TRANSFERMARKT" value={eur(p.tm)} />
          <Box label="VS MARKET" value={p.tm != null && p.p50 != null ? gap(p.p50, p.tm) : "–"}
            colour={p.tm == null ? C.text : up ? C.up : C.down} />
          <Box label="RATING" value={p.rating != null ? `${Math.round(p.rating)}` : "–"} />
        </div>
      </div>

      {/* facts and season */}
      <div style={{ display: "flex", marginTop: 24, ...PANEL, padding: "16px 8px" }}>
        {[
          ["AGE", p.age != null ? `${p.age}` : "–"],
          ["HEIGHT", p.height ? `${p.height} cm` : "–"],
          ["FOOT", p.foot ? p.foot[0].toUpperCase() + p.foot.slice(1) : "–"],
          ["CONTRACT", p.contractUntil ? shortDate(p.contractUntil) : "–"],
          ["LEAGUE", p.league ? LEAGUE[p.league] ?? p.league : "–"],
        ].map(([k, v]) => <Fact key={k} label={k} value={v} />)}
      </div>
      {season != null && played.length > 0 && (
        <div style={{ display: "flex", marginTop: 12, ...PANEL, padding: "16px 8px" }}>
          <Fact label={`${season}/${String(season + 1).slice(2)} GAMES`} value={`${played.length}`} />
          <Fact label="MINUTES" value={sum("minutes").toLocaleString("en")} />
          <Fact label="GOALS" value={`${sum("goals")}`} />
          <Fact label="ASSISTS" value={`${sum("assists")}`} />
          <Fact label="AVG RATING" value={avg != null ? avg.toFixed(2) : "–"} />
        </div>
      )}

      {/* rating parts and the breakdown */}
      <div style={{ display: "flex", gap: 16, marginTop: 16, flexGrow: 1, marginBottom: 16 }}>
        <Panel title={`How he plays${p.rating != null ? `, ${Math.round(p.rating)}/100` : ""}`}>
          <Radar axes={axes.map((a) => ({ label: a.label, value: Number(p.components[a.key]) }))} />
          <div style={{ display: "flex", fontSize: 14, color: C.dim, marginTop: 6 }}>Percentiles vs his position. Dashed ring: a typical regular</div>
        </Panel>
        {p.breakdown && (
          <Panel title="How Mercato got there">
            <Row label="Typical regular" value={eur(p.breakdown.start)} colour={C.muted} />
            {steps.slice(0, 11).map(([k, x]) => (
              <Row key={k} label={stepText(k, ctx).label} value={signed(x)} colour={x >= 0 ? C.up : C.down} />
            ))}
            <div style={{ display: "flex", height: 1.5, background: C.line, marginTop: 10 }} />
            <Row label="His value" value={eur(p.breakdown.end)} colour={C.accent} strong />
          </Panel>
        )}
      </div>
    </div>
  ));
}

function Box({ label, value, colour = C.text }: { label: string; value: string; colour?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", ...PANEL, borderRadius: 16, padding: "12px 18px", minWidth: 132 }}>
      <div style={{ display: "flex", fontFamily: "Mono", fontSize: 13, color: C.dim, letterSpacing: 2 }}>{label}</div>
      <div style={{ display: "flex", fontFamily: "Oswald", fontSize: 34, color: colour, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, padding: "0 14px" }}>
      <div style={{ display: "flex", fontFamily: "Mono", fontSize: 13, color: C.dim, letterSpacing: 1.5 }}>{label}</div>
      <div style={{ display: "flex", fontSize: 24, fontWeight: 600, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, ...PANEL, padding: "18px 22px" }}>
      <Kicker>{title}</Kicker>
      {children}
    </div>
  );
}

function Row({ label, value, colour, strong = false }: { label: string; value: string; colour: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 8,
                  fontSize: strong ? 22 : 18 }}>
      <div style={{ display: "flex", color: strong ? C.text : C.muted }}>{label}</div>
      <div style={{ display: "flex", fontFamily: "Mono", color: colour }}>{value}</div>
    </div>
  );
}

/** The page's radar, drawn for next/og: rings, spokes, his shape, and each part's percentile
 *  around the outside. */
function Radar({ axes }: { axes: { label: string; value: number }[] }) {
  const W = 400, H = 410, cx = W / 2, cy = H / 2 + 4, R = 132;
  const at = (i: number, r: number) => {
    const t = -Math.PI / 2 + (i / axes.length) * 2 * Math.PI;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  };
  const ring = (f: number) => axes.map((_, i) => at(i, R * f).join(",")).join(" ");
  const shape = axes.map((a, i) => at(i, R * Math.max(0.03, Math.min(1, a.value / 100))));
  return (
    <div style={{ display: "flex", position: "relative", width: W, height: H, alignSelf: "center" }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {[0.25, 0.75, 1].map((f) => <polygon key={f} points={ring(f)} fill="none" stroke={C.line} strokeWidth="1.5" />)}
        <polygon points={ring(0.5)} fill="none" stroke={C.dim} strokeWidth="1.5" strokeDasharray="5 5" />
        {axes.map((_, i) => {
          const [x, y] = at(i, R);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={C.line} strokeWidth="1.5" />;
        })}
        <polygon points={shape.map((q) => q.join(",")).join(" ")} fill={C.accent} fillOpacity="0.18"
          stroke={C.accent} strokeWidth="3" strokeLinejoin="round" />
        {shape.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill={C.accent} stroke={C.bg} strokeWidth="2" />)}
      </svg>
      {axes.map((a, i) => {
        const [x, y] = at(i, R + 36);
        return (
          <div key={a.label} style={{ position: "absolute", left: x - 70, top: y - 24, width: 140, display: "flex",
                                       flexDirection: "column", alignItems: "center" }}>
            <div style={{ display: "flex", fontSize: 17, color: C.muted }}>{a.label}</div>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 19, color: C.text }}>{Math.round(a.value)}</div>
          </div>
        );
      })}
    </div>
  );
}
