import { stripe, wash } from "@/lib/colour";

type Pair = [string | null, string | null];

/** The page's colour layer, behind everything. One team: its two colours as a diagonal
 * wash fading out down the page. Club and country (player pages): the club's wash on the
 * top half, the country's on the bottom, blended over the middle 15%. */
export function ColourLayer({ top, bottom }: { top: Pair; bottom?: Pair }) {
  const a = wash(...top);
  const b = bottom ? wash(...bottom) : null;
  const fade = "linear-gradient(to bottom, #000 0%, #000 42.5%, transparent 57.5%)";
  const rise = "linear-gradient(to bottom, transparent 42.5%, #000 57.5%, #000 100%)";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {a && (
        <div className="absolute inset-0"
          style={bottom
            ? { background: a, maskImage: fade, WebkitMaskImage: fade }
            : { background: a, maskImage: "linear-gradient(#000 55%, transparent)",
                WebkitMaskImage: "linear-gradient(#000 55%, transparent)" }} />
      )}
      {b && (
        <div className="absolute inset-0" style={{ background: b, maskImage: rise, WebkitMaskImage: rise }} />
      )}
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-bg" />
    </div>
  );
}

/** A thin bar in a team's two colours, along the top of its header card. */
export function KitStripe({ colours, className = "" }: { colours: Pair; className?: string }) {
  const s = stripe(...colours);
  if (!s) return null;
  return <div aria-hidden className={`h-1.5 w-full ${className}`} style={{ background: s }} />;
}
