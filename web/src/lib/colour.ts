// The colour layer (pitch deck, slides 41 and 42): a club's or nation's colours as a 20 to
// 30% tint over the dark base. Every club and nation has a primary and a secondary colour
// and both are used: a diagonal wash from one to the other (Barcelona blue into garnet, Real
// Madrid white into gold, Spain red into gold). White is a real colour here and tints like
// any other; only black is dropped, since black on a near-black base shows nothing.

export const TINT_OPACITY = 0.24;
// a white wash at full strength turns the base flat grey, so it sits a little lighter
const WHITE_OPACITY = 0.16;

type RGB = [number, number, number];

function rgb(hex: string | null | undefined): RGB | null {
  if (!hex) return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance([r, g, b]: RGB): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const isBlack = (c: RGB) => luminance(c) < 0.012;
const isWhite = (c: RGB) => luminance(c) > 0.8;
const same = (a: RGB, b: RGB) => a.every((v, i) => Math.abs(v - b[i]) < 12);

/** The two colours to use, in order. Black drops out (the other colour moves up); a missing
 * or repeated secondary leaves a single colour; neither usable means the neutral palette. */
export function kit(primary?: string | null, secondary?: string | null): RGB[] {
  const out: RGB[] = [];
  for (const c of [rgb(primary), rgb(secondary)]) {
    if (c && !isBlack(c) && !out.some((o) => same(o, c))) out.push(c);
  }
  return out;
}

function rgba(c: RGB, opacity = TINT_OPACITY): string {
  const o = isWhite(c) ? opacity * (WHITE_OPACITY / TINT_OPACITY) : opacity;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${o.toFixed(3)})`;
}

/** A tint as a CSS background: primary into secondary on a diagonal, or one flat colour,
 * or null for the neutral palette. */
export function wash(primary?: string | null, secondary?: string | null,
                     opacity = TINT_OPACITY, angle = 135): string | null {
  const k = kit(primary, secondary);
  if (!k.length) return null;
  const a = rgba(k[0], opacity);
  if (k.length === 1) return `linear-gradient(${a}, ${a})`;
  return `linear-gradient(${angle}deg, ${a} 0%, ${a} 40%, ${rgba(k[1], opacity)} 100%)`;
}

/** A solid two-colour stripe (the kit colours at full strength), for the edge of a header
 * card or a search result. */
export function stripe(primary?: string | null, secondary?: string | null): string | null {
  const k = kit(primary, secondary);
  if (!k.length) return null;
  const s = (c: RGB) => `rgb(${c.join(", ")})`;
  if (k.length === 1) return s(k[0]);
  return `linear-gradient(90deg, ${s(k[0])} 0 62%, ${s(k[1])} 62% 100%)`;
}

function lift(c: RGB): RGB {
  let x = c;
  for (let i = 0; i < 12 && luminance(x) < 0.2; i++) {
    x = x.map((v) => Math.round(v + (255 - v) * 0.15)) as RGB;
  }
  return x;
}

/** Solid accents for chart lines, badges and text on the dark base: the primary (white
 * included) and the secondary, each lifted until it reads clearly (Barcelona's dark blue is
 * a fine tint but too dark for a line). Falls back to the site accent. */
export function accents(primary?: string | null, secondary?: string | null): [string, string] {
  const k = kit(primary, secondary).map(lift);
  const s = (c: RGB) => `rgb(${c.join(", ")})`;
  if (!k.length) return ["var(--accent)", "var(--muted)"];
  return [s(k[0]), s(k[1] ?? k[0])];
}

export function accent(primary?: string | null, secondary?: string | null): string {
  return accents(primary, secondary)[0];
}

/** The colour for chart lines and markers. Like accent(), except a white primary gives way
 * to the secondary (Real Madrid's charts are gold), since Transfermarkt is drawn in white. */
export function chartColour(primary?: string | null, secondary?: string | null): string {
  const k = kit(primary, secondary);
  if (k.length > 1 && isWhite(k[0])) return accents(secondary, null)[0];
  return accent(primary, secondary);
}
