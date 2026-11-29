/* eslint-disable @next/next/no-img-element */
// Plain <img>: photos and crests are already small, sized copies in Supabase Storage, so
// Next's image optimiser would only spend quota re-encoding them.
import { initials } from "@/lib/format";

export function PlayerPhoto({ src, name, size = 48 }: { src: string | null; name: string; size?: number }) {
  const style = { width: size, height: size };
  if (!src) {
    return (
      <span style={style}
        className="inline-flex flex-none items-center justify-center rounded-full bg-panel-2 font-mono text-xs text-muted ring-1 ring-line">
        {initials(name)}
      </span>
    );
  }
  return (
    <img src={src} alt={name} width={size} height={size} loading="lazy"
      style={style} className="flex-none rounded-full bg-panel-2 object-cover ring-1 ring-line" />
  );
}

export function Crest({ src, name, size = 24 }: { src: string | null; name: string; size?: number }) {
  if (!src) {
    return <span style={{ width: size, height: size }} className="inline-block flex-none rounded-md bg-panel-2" />;
  }
  return (
    <img src={src} alt={`${name} crest`} width={size} height={size} loading="lazy"
      style={{ width: size, height: size }} className="flex-none object-contain" />
  );
}

export function Flag({ code, name }: { code: string | null; name: string | null }) {
  if (!code) return null;
  return <span className={`fi fi-${code} fis flag-round`} role="img" aria-label={name ?? code} title={name ?? ""} />;
}
