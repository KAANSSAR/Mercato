import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Shared bits for the share-card images (opengraph-image routes): fonts, colours, the logo.

export const OG_SIZE = { width: 1200, height: 630 };
export const C = {
  bg: "#0f1412", panel: "#161d19", line: "#26302a", text: "#f3efe8", muted: "#a3aaa3",
  dim: "#6d756e", accent: "#c8ec50", up: "#6fdc8c", down: "#ff7a6b",
};

const DIR = join(process.cwd(), "src/og/fonts");
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 500 | 600 | 900 }[]> | null = null;

/** Loaded once per server instance. */
export function ogFonts() {
  fonts ??= Promise.all([
    ["Anybody", "anybody-latin-900-normal.woff", 900],
    ["Oswald", "oswald-latin-600-normal.woff", 600],
    ["Oswald", "oswald-latin-ext-600-normal.woff", 600],
    ["Inter", "inter-latin-400-normal.woff", 400],
    ["Inter", "inter-latin-ext-400-normal.woff", 400],
    ["Inter", "inter-latin-600-normal.woff", 600],
    ["Inter", "inter-latin-ext-600-normal.woff", 600],
    ["Mono", "jetbrains-mono-latin-500-normal.woff", 500],
  ].map(async ([name, file, weight]) => ({
    name: name as string, weight: weight as 400 | 500 | 600 | 900,
    data: await readFile(join(DIR, file as string)),
  })));
  return fonts;
}

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 43) / 46} viewBox="8 11 46 43">
      <path d="M12 50 V25 L31 42 L50 15 V50" fill="none" stroke={C.accent} strokeWidth="7"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A colour safe to glow on the dark background, or the accent. */
export function glow(hex: string | null | undefined): string {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return C.accent;
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.12 || lum > 0.92 ? C.accent : hex;
}

/** An image as a data URL, or null if it can't be fetched: a missing photo shouldn't break
 *  the whole card. */
export async function inline(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const type = r.headers.get("content-type") ?? "image/png";
    if (!type.startsWith("image/") || type.includes("svg")) return null;
    return `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}
