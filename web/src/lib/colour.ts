// The colour layer (pitch deck, slides 41 and 42): a club's or nation's colour as a 20 to
// 30% tint over the dark base. White and black don't tint, so a white or black primary
// hands over to the secondary (Spurs navy, Real Madrid gold); if both are, stay neutral.

export const TINT_OPACITY = 0.24;

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function usable(hex: string | null | undefined): [number, number, number] | null {
  if (!hex) return null;
  const c = rgb(hex);
  if (!c) return null;
  const l = luminance(c);
  return l > 0.8 || l < 0.012 ? null : c;
}

/** The colour to tint with, as an rgba() string, or null for the neutral palette. */
export function tint(primary?: string | null, secondary?: string | null,
                     opacity = TINT_OPACITY): string | null {
  const c = usable(primary) ?? usable(secondary);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${opacity})` : null;
}

/** A solid accent (for chart lines, badges, text on the dark base) from the same rule,
 * lifted towards white until it reads clearly on the dark base (Barcelona's dark blue is a
 * fine tint but too dark for a line or a label), or the site accent. */
export function accent(primary?: string | null, secondary?: string | null): string {
  let c = usable(primary) ?? usable(secondary);
  if (!c) return "var(--accent)";
  for (let k = 0; k < 12 && luminance(c) < 0.2; k++) {
    c = c.map((v) => Math.round(v + (255 - v) * 0.15)) as [number, number, number];
  }
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Club over country: the club's tint in the top half, the country's in the bottom, with a
 * soft seam over about 15% of the height. Either may be missing. */
export function layer(club: string | null, nation: string | null): string {
  const top = club ?? "transparent";
  const bottom = nation ?? "transparent";
  return `linear-gradient(to bottom, ${top} 0%, ${top} 42.5%, ${bottom} 57.5%, ${bottom} 100%)`;
}
