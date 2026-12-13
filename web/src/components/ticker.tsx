import Link from "next/link";
import { getRanking } from "@/lib/data";
import { eur } from "@/lib/format";

// A market ticker under the hero: the most valuable players with Mercato's value and how
// far it sits from Transfermarkt, scrolling forever, paused on hover.
export async function Ticker() {
  const players = await getRanking("top", ["ST", "W", "AM", "CM", "DM", "CB", "FB", "GK"], 24);
  if (!players.length) return null;
  const items = players.map((p) => {
    const g = p.p50 && p.tm ? p.p50 / p.tm - 1 : null;
    return (
      <Link prefetch={false} key={p.id} href={`/players/${p.id}`} className="press flex items-center gap-2 px-5 hover:text-accent">
        <span className="whitespace-nowrap text-sm text-text">{p.name}</span>
        <span className="num text-sm">{eur(p.p50)}</span>
        {g != null && (
          <span className={`num text-xs ${g >= 0 ? "text-up" : "text-down"}`}>
            {g >= 0 ? "▲" : "▼"} {Math.round(Math.abs(g) * 100)}%
          </span>
        )}
      </Link>
    );
  });
  return (
    <div className="ticker relative overflow-hidden border-y border-line bg-panel/60 py-2.5 text-muted"
      style={{ maskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)",
               WebkitMaskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)" }}>
      <div className="ticker-track flex w-max">
        <div className="flex">{items}</div>
        <div className="flex" aria-hidden>{items}</div>
      </div>
    </div>
  );
}
