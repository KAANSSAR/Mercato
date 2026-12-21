import { getTopByYear } from "@/lib/data";
import { eur } from "@/lib/format";
import { C, Label, storyCard } from "@/lib/story-card";
import { story } from "@/lib/stories";

// The story as one image: Europe's most valuable player each summer.
export async function GET() {
  const top = await getTopByYear(1);
  const max = Math.max(...top.map((p) => p.value), 1);
  const rows = top.slice(-11);
  return storyCard({
    kicker: story("most-valuable").kicker,
    title: "The most valuable footballer, every summer",
    foot: "Mercato re-run as of 1 July each year with only what was known then. Top-five-league regulars.",
    body: (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flexGrow: 1 }}>
        {rows.map((p) => (
          <div key={p.year} style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", width: 100, flexShrink: 0, fontSize: 28, color: C.dim }}>{p.year}</div>
            <div style={{ display: "flex", flexDirection: "column", width: 440, flexShrink: 0 }}>
              <div style={{ display: "flex", fontFamily: "Oswald", fontSize: 40, textTransform: "uppercase", lineHeight: 1 }}>
                {p.name}
              </div>
              <div style={{ display: "flex", fontSize: 19, color: C.muted, marginTop: 4 }}>{p.club ?? ""}</div>
            </div>
            <div style={{ display: "flex", width: 260, flexShrink: 0, height: 14, background: C.panel2, borderRadius: 7, marginRight: 24 }}>
              <div style={{ display: "flex", width: Math.max(14, (p.value / max) * 260), background: C.accent, borderRadius: 7 }} />
            </div>
            <div style={{ display: "flex", width: 112, flexShrink: 0, justifyContent: "flex-end", fontSize: 30 }}>{eur(p.value)}</div>
          </div>
        ))}
        {!rows.length && <Label>Coming with the next model run</Label>}
      </div>
    ),
  });
}
