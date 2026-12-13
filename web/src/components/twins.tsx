"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Profile, Twin } from "@/lib/data";
import { initials } from "@/lib/format";
import { closeness, fmtMetric, ordinal, seasonLabel, TWIN_METRICS } from "@/lib/twins";
import { Count } from "./count";
import { useInView } from "./in-view";

const ANGLES = [-128, -52, 18, 152, 92]; // where the top five sit around the target, in degrees

// a short name for labels: the surname, unless it's "Junior" and the like
function short(name: string): string {
  const w = name.split(/\s+/);
  const last = w[w.length - 1];
  return w.length > 1 && /^(junior|jr\.?|júnior|filho|neto)$/i.test(last) ? w[w.length - 2] : last;
}

function useSmall() {
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 639px)");
    const on = () => setSmall(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return small;
}

function when(p: Profile): string {
  if (p.season > 0) return seasonLabel(p.season);
  if (p.first && p.last) return p.first === p.last ? seasonLabel(p.first) : `${seasonLabel(p.first).slice(0, 4)}–${seasonLabel(p.last).slice(5)}`;
  return "Career";
}

function Face({ p, size, ring = "var(--line)", className = "" }:
    { p: Profile; size: number; ring?: string; className?: string }) {
  const style = { width: size, height: size, boxShadow: `0 0 0 2px var(--bg), 0 0 0 ${size > 80 ? 5 : 4}px ${ring}` };
  return p.photo
    ? <img src={p.photo} alt={p.name} width={size} height={size} style={style}
        className={`max-w-none rounded-full bg-panel-2 object-cover ${className}`} />
    : <span style={style}
        className={`inline-flex items-center justify-center rounded-full bg-panel-2 font-mono text-muted ${className}`}>
        {initials(p.name)}
      </span>;
}

/** The target in the middle, his five nearest around him, each as far out as he is different. */
function Radial({ target, twins, selected, onSelect }:
    { target: Profile; twins: Twin[]; selected: number; onSelect: (i: number) => void }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const small = useSmall();
  const [hover, setHover] = useState<number | null>(null);
  const top = twins.slice(0, 5);
  const far = Math.max(3, Math.ceil(Math.max(...top.map((t) => t.distance), 1)));
  const R = 41; // % of the box for the farthest ring
  const rings = Array.from({ length: far }, (_, i) => i + 1);
  const pos = (t: Twin, i: number) => {
    const a = (ANGLES[i] * Math.PI) / 180, r = Math.max(small ? 27 : 22, (t.distance / far) * R);
    return { x: 50 + Math.cos(a) * r, y: 50 + Math.sin(a) * r };
  };
  return (
    <div ref={ref} className="relative mx-auto aspect-square w-full max-w-[460px]">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        {rings.map((d) => (
          <g key={d}>
            <circle cx="50" cy="50" r={(d / far) * R} fill="none" stroke="var(--line)" strokeWidth="0.25"
              strokeDasharray={d === far ? "0" : "0.8 1.2"} />
            <text x={50 + (d / far) * R * 0.707 + 1} y={50 - (d / far) * R * 0.707 - 1}
              className="fill-[var(--dim)] font-mono" fontSize="2.2">d = {d}</text>
          </g>
        ))}
        {top.map((t, i) => {
          const { x, y } = pos(t, i);
          const len = Math.hypot(x - 50, y - 50);
          return (
            <line key={t.id + "-" + t.season} x1="50" y1="50" x2={x} y2={y}
              stroke={i === selected ? "var(--accent)" : "var(--dim)"} strokeWidth={i === selected ? 0.55 : 0.3}
              strokeDasharray={len} strokeDashoffset={inView ? 0 : len}
              style={{ transition: `stroke-dashoffset 0.9s cubic-bezier(.2,.7,.2,1) ${0.15 + i * 0.12}s, stroke 0.2s` }} />
          );
        })}
      </svg>

      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <Face p={target} size={small ? 60 : 84} ring="var(--accent)" />
      </div>

      {top.map((t, i) => {
        const { x, y } = pos(t, i);
        const on = i === selected;
        const up = y < 47;
        const size = small ? (on ? 44 : 38) : on ? 58 : 50;
        return (
          <button key={t.id + "-" + t.season} type="button" onClick={() => onSelect(i)}
            aria-label={`${t.name}, ${when(t)}, distance ${t.distance.toFixed(2)}`}
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            className="group absolute z-[1] h-0 w-0 hover:z-10 focus-visible:z-10" style={{ left: `${x}%`, top: `${y}%` }}>
            {/* the face sits on the point; the label goes outwards, away from the centre */}
            <span className="absolute left-0 top-0 block"
              style={{ opacity: inView ? 1 : 0,
                       transform: `translate(-50%, -50%) scale(${!inView ? 0.6 : hover === i ? 1.12 : 1})`,
                       transition: hover === i || hover != null
                         ? "transform 0.2s cubic-bezier(.2,.7,.2,1.3)"
                         : `opacity 0.5s ${0.5 + i * 0.12}s, transform 0.5s cubic-bezier(.2,.7,.2,1.3) ${0.5 + i * 0.12}s` }}>
              <Face p={t} size={size} ring={on ? "var(--accent)" : "var(--line)"} />
            </span>
            <span className="absolute left-0 flex -translate-x-1/2 flex-col items-center"
              style={{ [up ? "bottom" : "top"]: size / 2 + 6, opacity: inView ? 1 : 0,
                       transition: `opacity 0.5s ${0.65 + i * 0.12}s` }}>
              <span className={`whitespace-nowrap text-[11px] font-semibold sm:text-[13px] ${on ? "text-accent" : "text-text"}`}>
                #{t.rank} {short(t.name)}
              </span>
              <span className="whitespace-nowrap font-mono text-[9px] text-dim sm:text-[10px]">
                {when(t)} · d {t.distance.toFixed(2)}
              </span>
              {hover === i && (
                <span className="mt-1 whitespace-nowrap rounded-md border border-line bg-bg/95 px-2 py-1 text-[11px] text-muted shadow-xl shadow-black/40 backdrop-blur">
                  {[t.club, closeness(t.distance)].filter(Boolean).join(" · ")}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Each metric as a percentile, the target and the selected twin on the same track. */
function Strip({ target, twin }: { target: Profile; twin: Twin | null }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  return (
    <div ref={ref}>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-accent" />{target.name} · {when(target)}</span>
        {twin && <span className="flex items-center gap-2 text-muted"><i className="h-2.5 w-2.5 rounded-full border-2 border-text" />{twin.name} · {when(twin)}</span>}
      </div>
      <ul className="space-y-1">
        {TWIN_METRICS.map((m, i) => {
          const a = target.metrics[m.key]?.p ?? null;
          const b = twin?.metrics[m.key]?.p ?? null;
          const close = a != null && b != null && Math.abs(a - b) <= 8;
          const lo = a != null && b != null ? Math.min(a, b) : null;
          const hi = a != null && b != null ? Math.max(a, b) : null;
          return (
            <li key={m.key} tabIndex={0}
              onPointerEnter={() => setHover(m.key)} onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(m.key)} onBlur={() => setHover(null)}
              className={`relative grid cursor-default grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_4.5rem] items-center gap-3 rounded-lg px-2 py-1.5 outline-none transition-colors sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_4.5rem] ${close ? "bg-accent/10" : ""} ${hover === m.key ? "bg-panel-2" : ""}`}>
              <span className={`truncate text-sm ${close ? "text-text" : "text-muted"}`}>{m.label}</span>
              <span className="relative h-5">
                <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
                <span className="absolute left-1/2 top-1/2 h-2 w-px -translate-y-1/2 bg-line" />
                {lo != null && hi != null && (
                  <span className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded bg-text/25"
                    style={{ left: `${lo}%`, width: `${hi - lo}%`, transition: "all 0.5s" }} />
                )}
                {b != null && (
                  <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-text bg-bg"
                    style={{ left: `${inView ? b : 0}%`, transition: `left 0.8s cubic-bezier(.2,.7,.2,1) ${i * 0.05}s` }} />
                )}
                {a != null && (
                  <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_12px_var(--accent)]"
                    style={{ left: `${inView ? a : 0}%`, transition: `left 0.8s cubic-bezier(.2,.7,.2,1) ${i * 0.05}s` }} />
                )}
              </span>
              <span className="num text-right text-sm">
                <span className="text-accent">{a ?? "–"}</span>
                {twin && <span className="text-dim"> / {b ?? "–"}</span>}
              </span>
              {hover === m.key && (
                <span className="pointer-events-none absolute right-2 top-full z-20 mt-1 w-64 rounded-lg border border-line bg-bg/95 px-3 py-2 text-xs shadow-xl shadow-black/40 backdrop-blur">
                  <span className="mb-1.5 block text-muted">{m.about}</span>
                  <span className="flex justify-between"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-accent" />{target.name}</span>
                    <span className="num text-text">{fmtMetric(m.key, target.metrics[m.key]?.v)} · {ordinal(a)}</span></span>
                  {twin && <span className="mt-0.5 flex justify-between"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full border border-text" />{twin.name}</span>
                    <span className="num text-text">{fmtMetric(m.key, twin.metrics[m.key]?.v)} · {ordinal(b)}</span></span>}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-dim">
        Percentiles against {target.season > 0 ? "players in the same position, the same season" : "every career in the same position"}.
        Highlighted rows: within 8 points of each other. Hover or tap a row for the raw numbers.
      </p>
    </div>
  );
}

export function TwinBoard({ target, twins, compareHref }:
    { target: Profile; twins: Twin[]; compareHref: string }) {
  const [sel, setSel] = useState(0);
  const { ref: listRef, inView: listIn } = useInView<HTMLOListElement>();
  const twin = twins[sel] ?? null;
  const maxD = Math.max(...twins.map((t) => t.distance), 1);

  return (
    <>
      <section className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="card p-5 sm:p-6">
          <p className="label">The closest {target.season > 0 ? "seasons" : "players"}</p>
          <h2 className="mt-1 text-xl font-semibold">Top five</h2>
          <p className="font-mono text-xs text-dim">distance from {short(target.name)} {when(target)} · all {TWIN_METRICS.length} metrics · tap one to compare</p>
          <div className="mt-2"><Radial target={target} twins={twins} selected={sel} onSelect={setSel} /></div>
        </div>
        <div className="card p-5 sm:p-6">
          <p className="label">The inputs</p>
          <h2 className="mt-1 text-xl font-semibold">{TWIN_METRICS.length} metrics, side by side</h2>
          <div className="mt-4"><Strip target={target} twin={twin} /></div>
          {twin && (
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              <Link prefetch={false} href={`/players/${twin.id}`} className="chip">{twin.name}&apos;s page</Link>
              <Link prefetch={false} href={compareHref.replace("{id}", String(twin.id))} className="chip">Compare the two</Link>
            </div>
          )}
        </div>
      </section>

      <section className="card mt-6 p-5 sm:p-6">
        <p className="label">How close</p>
        <h2 className="mt-1 text-xl font-semibold">The ten nearest</h2>
        <p className="font-mono text-xs text-dim">lower = closer</p>
        <ol ref={listRef} className="mt-4 space-y-1">
          {twins.map((t, i) => (
            <li key={t.id + "-" + t.season}>
              <button type="button" onClick={() => { setSel(i); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className={`group grid w-full grid-cols-[1.75rem_auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-panel-2 sm:grid-cols-[1.75rem_auto_minmax(0,14rem)_minmax(0,1fr)] ${i === sel ? "bg-panel-2" : ""}`}>
                <span className="num text-sm text-dim">{t.rank}</span>
                <Face p={t} size={36} ring={i === sel ? "var(--accent)" : "var(--line)"} />
                <span className="min-w-0">
                  <span className="text-link block truncate text-sm font-medium">{t.name}</span>
                  <span className="block truncate text-xs text-muted">{[t.club, when(t)].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="col-span-3 flex items-center gap-3 sm:col-span-1">
                  <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-line">
                    <span className={`absolute inset-y-0 left-0 rounded-full ${i === sel ? "bg-accent" : "bg-text/70"}`}
                      style={{ width: listIn ? `${(t.distance / maxD) * 100}%` : "0%",
                               transition: `width 0.9s cubic-bezier(.2,.7,.2,1) ${i * 0.05}s, background-color 0.2s` }} />
                  </span>
                  <Count className="num w-10 text-right text-sm">{t.distance.toFixed(2)}</Count>
                  <span className="hidden w-28 text-xs text-dim lg:block">{closeness(t.distance)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
