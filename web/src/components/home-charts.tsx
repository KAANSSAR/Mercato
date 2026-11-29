"use client";
// Interactive bar and line charts for the home page's Mercato numbers. Formats are passed
// as names (not functions), since these are rendered from server components.
import { useState } from "react";
import { eur } from "@/lib/format";
import { Tip, TipRow, useSvgPointer } from "./charts";
import { EASE, useInView } from "./in-view";

export type Format = "pct" | "signed" | "eur" | "count" | "corr";

export const fmt = (f: Format, v: number): string => {
  switch (f) {
    case "pct": return `${Math.round(v * 100)}%`;
    case "signed": if (Math.abs(v) < 1e-9) return "0%";
      return `${v >= 0 ? "+" : "−"}${(Math.abs(v) * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0)}%`;
    case "eur": return eur(v);
    case "count": return v.toLocaleString("en-GB");
    case "corr": return v.toFixed(2);
  }
};

type Series = { name: string; values: number[]; colour: string };

function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  // first tick at or below lo, last at or above hi, so nothing is drawn off the axis
  const first = Math.floor(lo / step + 1e-9) * step;
  for (let v = first; v < hi + step - 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

/** Bars per category, one or two series side by side. With signed, a single series takes
 * green above zero and orange below. Hover a category for its numbers. */
export function BarChart({ categories, series, format, signed = false, details, height = 220,
                           note, selected = null, onSelect }:
    { categories: string[]; series: Series[]; format: Format; signed?: boolean;
      details?: [string, string][][]; height?: number; note?: string;
      selected?: number | null; onSelect?: (i: number | null) => void }) {
  const w = 560, h = height, padL = 46, padR = 8, padT = 14, padB = 28;
  const { ref, at } = useSvgPointer(w, h);
  const [hover, setHover] = useState<number | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  const all = series.flatMap((s) => s.values);
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  const pad = (hi - lo) * 0.12;
  const ticks = niceTicks(lo - (lo < 0 ? pad : 0), hi + pad);
  const y0 = Math.min(ticks[0], lo), y1 = Math.max(ticks[ticks.length - 1], hi);
  const y = (v: number) => padT + ((y1 - v) / (y1 - y0 || 1)) * (h - padT - padB);
  const band = (w - padL - padR) / categories.length;
  const barW = Math.min(44, (band * 0.7) / series.length);

  function idx(e: React.PointerEvent | React.MouseEvent): number | null {
    const p = at(e as React.PointerEvent);
    if (!p) return null;
    const i = Math.floor((p[0] - padL) / band);
    return i >= 0 && i < categories.length ? i : null;
  }
  const onMove = (e: React.PointerEvent) => setHover(idx(e));

  return (
    <div ref={viewRef} className="relative">
      <svg ref={ref} viewBox={`0 0 ${w} ${h}`} className="h-auto w-full touch-none select-none" role="img"
        aria-label={series.map((s) => s.name).join(" and ")}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        onClick={(e) => { const i = idx(e); onSelect?.(i == null || i === selected ? null : i); }}
        style={{ cursor: onSelect ? "pointer" : undefined }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--line)"
              strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={padL - 6} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="var(--dim)"
              fontFamily="var(--font-mono)">{fmt(format, t)}</text>
          </g>
        ))}
        {selected != null && (
          <rect x={padL + selected * band} y={padT} width={band} height={h - padT - padB}
            fill="var(--text)" fillOpacity={0.07} rx={6} />
        )}
        {hover != null && hover !== selected && (
          <rect x={padL + hover * band} y={padT} width={band} height={h - padT - padB}
            fill="var(--text)" fillOpacity={0.04} rx={6} />
        )}
        {categories.map((c, i) => (
          <g key={c}>
            {series.map((s, k) => {
              const v = s.values[i];
              const x = padL + i * band + band / 2 - (series.length * barW) / 2 + k * barW;
              const top = y(Math.max(0, v)), bot = y(Math.min(0, v));
              const colour = signed && series.length === 1 ? (v >= 0 ? "var(--up)" : "var(--down)") : s.colour;
              // bars grow out of the zero line each time the chart scrolls into view
              return <rect key={s.name} x={x + 1} y={top} width={barW - 2} height={Math.max(1, bot - top)}
                rx={3} fill={colour}
                style={{ transformBox: "fill-box", transformOrigin: v >= 0 ? "bottom" : "top",
                         transform: inView ? "scaleY(1)" : "scaleY(0)",
                         transition: `transform 0.9s ${EASE} ${(i * series.length + k) * 0.06}s, opacity 0.2s` }}
                opacity={(selected != null ? selected === i || hover === i : hover == null || hover === i) ? 0.95 : 0.4} />;
            })}
            <text x={padL + i * band + band / 2} y={h - 9} textAnchor="middle" fontSize={10}
              fill={hover === i || selected === i ? "var(--text)" : "var(--dim)"} fontFamily="var(--font-mono)">{c}</text>
          </g>
        ))}
      </svg>
      {hover != null && (
        <Tip x={(padL + (hover + 0.5) * band) / w}
          y={y(Math.max(...series.map((s) => s.values[hover]), 0)) / h}>
          <p className="font-semibold text-text">{categories[hover]}</p>
          <div className="mt-1 space-y-0.5">
            {series.map((s) => (
              <TipRow key={s.name} k={s.name} v={fmt(format, s.values[hover])}
                colour={signed && series.length === 1 ? (s.values[hover] >= 0 ? "var(--up)" : "var(--down)") : s.colour} />
            ))}
            {details?.[hover]?.map(([k, v]) => <TipRow key={k} k={k} v={v} />)}
          </div>
          {onSelect && <p className="mt-1.5 text-[11px] text-dim">{hover === selected ? "Click to clear" : "Click to pick"}</p>}
        </Tip>
      )}
      {note && <p className="mt-1 text-xs text-dim">{note}</p>}
    </div>
  );
}

/** One or more lines over categories (years). Hover for a crosshair and the values. */
export function LineChart({ categories, series, format, domain, details, height = 220,
                            selected = null, onSelect }:
    { categories: string[]; series: Series[]; format: Format; domain?: [number, number];
      details?: [string, string][][]; height?: number;
      selected?: number | null; onSelect?: (i: number | null) => void }) {
  const w = 560, h = height, padL = 46, padR = 14, padT = 14, padB = 28;
  const { ref, at } = useSvgPointer(w, h);
  const [hover, setHover] = useState<number | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  const all = series.flatMap((s) => s.values);
  if (!all.length) return <p className="py-10 text-center text-sm text-muted">Nothing selected.</p>;
  const ticks = niceTicks(domain?.[0] ?? Math.min(...all) * 0.9, domain?.[1] ?? Math.max(...all) * 1.08);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const x = (i: number) => padL + (categories.length === 1 ? 0.5 : i / (categories.length - 1)) * (w - padL - padR);
  const y = (v: number) => padT + ((y1 - v) / (y1 - y0 || 1)) * (h - padT - padB);

  function idx(e: React.PointerEvent | React.MouseEvent): number | null {
    const p = at(e as React.PointerEvent);
    if (!p) return null;
    let best = 0;
    categories.forEach((_, i) => { if (Math.abs(x(i) - p[0]) < Math.abs(x(best) - p[0])) best = i; });
    return best;
  }
  const onMove = (e: React.PointerEvent) => setHover(idx(e));

  return (
    <div ref={viewRef} className="relative">
      <svg ref={ref} viewBox={`0 0 ${w} ${h}`} className="h-auto w-full touch-none select-none" role="img"
        aria-label={series.map((s) => s.name).join(" and ")}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        onClick={(e) => { const i = idx(e); onSelect?.(i == null || i === selected ? null : i); }}
        style={{ cursor: onSelect ? "pointer" : undefined }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={padL - 6} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="var(--dim)"
              fontFamily="var(--font-mono)">{fmt(format, t)}</text>
          </g>
        ))}
        {selected != null && <rect x={x(selected) - 14} y={padT} width={28} height={h - padT - padB}
          rx={6} fill="var(--text)" fillOpacity={0.07} />}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={h - padB} stroke="var(--dim)" />}
        {series.map((s) => (
          <g key={s.name}>
            {/* the line draws itself left to right each time it scrolls into view */}
            <polyline points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none"
              stroke={s.colour} strokeWidth={2.5} strokeLinejoin="round" pathLength={1}
              strokeDasharray={1} strokeDashoffset={inView ? 0 : 1}
              style={{ transition: `stroke-dashoffset 1.4s ${EASE}` }} />
            {s.values.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={hover === i || selected === i ? 5.5 : categories.length > 20 ? 2 : 3.5}
                fill={hover === i || selected === i ? s.colour : "var(--bg)"} stroke={s.colour} strokeWidth={2}
                style={{ opacity: inView ? 1 : 0,
                         transition: `opacity 0.3s ${(i / Math.max(1, s.values.length - 1)) * 1.2}s` }} />
            ))}
          </g>
        ))}
        {categories.map((c, i) => {
          // thin the labels out when there are many points (model runs)
          const every = Math.ceil(categories.length / 8);
          if (i % every && i !== categories.length - 1 && i !== hover) return null;
          const anchor = categories.length > 1 && i === 0 ? "start"
            : categories.length > 1 && i === categories.length - 1 ? "end" : "middle";
          return <text key={`${c}-${i}`} x={x(i)} y={h - 9} textAnchor={anchor} fontSize={10}
            fill={hover === i || selected === i ? "var(--text)" : "var(--dim)"} fontFamily="var(--font-mono)">{c}</text>;
        })}
      </svg>
      {hover != null && (
        <Tip x={x(hover) / w} y={y(Math.max(...series.map((s) => s.values[hover]))) / h}>
          <p className="font-semibold text-text">{categories[hover]}</p>
          <div className="mt-1 space-y-0.5">
            {series.map((s) => <TipRow key={s.name} k={s.name} v={fmt(format, s.values[hover])} colour={s.colour} />)}
            {details?.[hover]?.map(([k, v]) => <TipRow key={k} k={k} v={v} />)}
          </div>
        </Tip>
      )}
    </div>
  );
}

/** A legend row for a chart. With onToggle, each item is a button that hides or shows
 * its series. */
export function Legend({ items, hidden, onToggle }:
    { items: { name: string; colour: string }[]; hidden?: Set<string>;
      onToggle?: (name: string) => void }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => {
        const off = hidden?.has(i.name);
        const inner = (
          <>
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: off ? "transparent" : i.colour,
              boxShadow: off ? `inset 0 0 0 1.5px ${i.colour}` : undefined }} />
            <span className={off ? "line-through opacity-60" : ""}>{i.name}</span>
          </>
        );
        return onToggle
          ? <button key={i.name} type="button" onClick={() => onToggle(i.name)}
              className="press flex items-center gap-1.5 rounded px-1 hover:bg-panel-2 hover:text-text" aria-pressed={!off}>{inner}</button>
          : <span key={i.name} className="flex items-center gap-1.5">{inner}</span>;
      })}
    </div>
  );
}

/** A row of pill buttons, one selected. */
export function Pills<T extends string | number>({ options, value, onChange }:
    { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button key={String(o.value)} type="button" onClick={() => onChange(o.value)}
          className={`chip ${o.value === value ? "border-text text-text" : "hover:text-text"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
