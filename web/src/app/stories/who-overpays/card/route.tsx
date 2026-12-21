import { getOverpay } from "@/lib/data";
import { C, Label, storyCard } from "@/lib/story-card";
import { pct, story } from "@/lib/stories";

// The story as one image: the clubs furthest over and under value on a typical signing.
export async function GET() {
  const o = await getOverpay();
  const over = o.clubs.slice(0, 5);
  const under = o.clubs.slice(-5).reverse().filter((c) => !over.includes(c) && c.premium < 0);
  const max = Math.max(...o.clubs.map((c) => Math.abs(c.premium)), 0.01);
  const row = (c: (typeof over)[number]) => {
    const col = c.premium >= 0 ? C.down : C.up;
    return (
      <div key={c.club} style={{ display: "flex", alignItems: "center", marginTop: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 470, flexShrink: 0 }}>
          <div style={{ display: "flex", fontFamily: "Oswald", fontSize: 38, textTransform: "uppercase", lineHeight: 1 }}>{c.club}</div>
          <div style={{ display: "flex", fontSize: 18, color: C.muted, marginTop: 4 }}>{c.deals} signings</div>
        </div>
        <div style={{ display: "flex", width: 300, flexShrink: 0, height: 14, background: C.panel2, borderRadius: 7, marginRight: 24 }}>
          <div style={{ display: "flex", width: Math.max(14, (Math.abs(c.premium) / max) * 300), background: col, borderRadius: 7 }} />
        </div>
        <div style={{ display: "flex", width: 142, flexShrink: 0, justifyContent: "flex-end", fontSize: 32, color: col }}>{pct(c.premium)}</div>
      </div>
    );
  };
  return storyCard({
    kicker: story("who-overpays").kicker,
    title: "Which clubs overpay?",
    foot: `Median fee over a fair price (between Mercato's value and Transfermarkt's), ${o.deals.toLocaleString("en")} fees for top-five-league regulars since ${o.byYear[0]?.year ?? ""}.`,
    body: o.clubs.length ? (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <Label colour={C.down}>Pay the most over value</Label>
        {over.map(row)}
        <div style={{ display: "flex", height: 56 }} />
        {under.length > 0 && <Label colour={C.up}>Pay under value</Label>}
        {under.map(row)}
      </div>
    ) : <Label>Coming with the next model run</Label>,
  });
}
