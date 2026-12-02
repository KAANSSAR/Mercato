"use client";
import { useState } from "react";
import { Tip, TipRow, useSvgPointer } from "./charts";
import { useInView } from "./in-view";

export const A_COLOUR = "#c8ec50";
export const B_COLOUR = "#7cc4ff";
const EASE = "cubic-bezier(.2,.7,.2,1)";

/** Two players' values for the same things, each bar growing out from the middle. */
export function Butterfly({ rows, a, b }:
    { rows: { label: string; about?: string; a: number | null; b: number | null; fmt?: (v: number) => string }[];
      a: string; b: string }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div ref={ref}>
      <div className="mb-3 grid grid-cols-[1fr_7rem_1fr] px-1 text-xs text-muted sm:grid-cols-[1fr_11rem_1fr]">
        <span className="truncate" style={{ color: A_COLOUR }}>{a}</span>
        <span />
        <span className="truncate text-right" style={{ color: B_COLOUR }}>{b}</span>
      </div>
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const fmt = r.fmt ?? ((v: number) => `${Math.round(v)}`);
          const win = r.a != null && r.b != null && Math.round(r.a) !== Math.round(r.b) ? (r.a > r.b ? "a" : "b") : null;
          const bar = (v: number | null, side: "a" | "b") => (
            <span className={`relative h-6 ${side === "a" ? "flex justify-end" : "flex"}`}>
              <span className="absolute inset-y-[9px] inset-x-0 rounded-full bg-line/60" />
              <span className="relative h-full rounded-md"
                style={{ width: inView && v != null ? `${Math.max(2, Math.min(100, v))}%` : "0%",
                         background: side === "a" ? A_COLOUR : B_COLOUR,
                         opacity: win && win !== side ? 0.35 : 0.95,
                         transition: `width 0.9s ${EASE} ${i * 0.06}s, opacity 0.3s` }} />
              <span className={`num absolute top-1/2 -translate-y-1/2 text-xs font-semibold text-bg ${side === "a" ? "right-1.5" : "left-1.5"}`}
                style={{ opacity: inView && v != null && v > 14 ? 1 : 0, transition: `opacity 0.3s ${0.6 + i * 0.06}s` }}>
                {v != null ? fmt(v) : ""}
              </span>
            </span>
          );
          return (
            <li key={r.label} title={r.about} className="grid grid-cols-[1fr_7rem_1fr] items-center gap-2 rounded-lg px-1 py-0.5 transition-colors hover:bg-panel-2/60 sm:grid-cols-[1fr_11rem_1fr]">
              {bar(r.a, "a")}
              <span className="text-center text-xs text-muted sm:text-sm">{r.label}</span>
              {bar(r.b, "b")}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Both players' rating now and over the next six seasons. */
export function DualProjection({ a, b, startYear }:
    { a: { name: string; path: (number | null)[] }; b: { name: string; path: (number | null)[] }; startYear: number }) {
  const w = 560, h = 240, padX = 34, padY = 24;
  const { ref, at } = useSvgPointer(w, h);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => padX + (i * (w - 2 * padX)) / 6;
  const y = (v: number) => padY + ((100 - v) * (h - 2 * padY)) / 100;
  const pts = (p: (number | null)[]) => p.map((v, i) => ({ i, v }))
    .filter((q): q is { i: number; v: number } => q.v != null && Number.isFinite(q.v));
  const season = (i: number) => `${startYear + i}/${String(startYear + i + 1).slice(2)}`;
  const series = [{ ...a, c: A_COLOUR, p: pts(a.path) }, { ...b, c: B_COLOUR, p: pts(b.path) }];
  if (series.every((s) => s.p.length < 2)) return <p className="text-sm text-muted">Not enough minutes to project yet.</p>;

  function onMove(e: React.PointerEvent) {
    const q = at(e);
    if (!q) return;
    setHover(Math.max(0, Math.min(6, Math.round(((q[0] - padX) / (w - 2 * padX)) * 6))));
  }

  return (
    <div ref={viewRef} className="relative">
      <svg ref={ref} viewBox={`0 0 ${w} ${h}`} className="h-auto w-full touch-none select-none" role="img"
        aria-label="Both players' rating now and projected"
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        {[25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={padX} x2={w - padX} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray={v === 50 ? "3 4" : "0"} />
            <text x={padX - 8} y={y(v) + 4} textAnchor="end" className="fill-[var(--dim)] font-mono" fontSize="10">{v}</text>
          </g>
        ))}
        {Array.from({ length: 7 }, (_, i) => (
          <text key={i} x={x(i)} y={h - 4} textAnchor="middle" className="fill-[var(--dim)] font-mono" fontSize="10">
            {i === 0 ? "now" : season(i).slice(2)}
          </text>
        ))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={padY} y2={h - padY} stroke="var(--dim)" strokeDasharray="2 3" />}
        {series.map((s, k) => {
          if (s.p.length < 2) return null;
          const d = s.p.map((q) => `${x(q.i)},${y(q.v)}`).join(" ");
          return (
            <g key={k}>
              <polyline points={d} fill="none" stroke={s.c} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
                pathLength={1} strokeDasharray={1} strokeDashoffset={inView ? 0 : 1}
                style={{ transition: `stroke-dashoffset 1.2s ${EASE} ${k * 0.15}s` }} />
              {s.p.map((q) => (
                <circle key={q.i} cx={x(q.i)} cy={y(q.v)} r={hover === q.i ? 5 : 3} fill={s.c}
                  style={{ opacity: inView ? 1 : 0, transition: `opacity 0.4s ${0.8 + q.i * 0.05}s` }} />
              ))}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <Tip x={x(hover) / w} y={0.3}>
          <p className="mb-1 font-mono text-[10px] text-dim">{hover === 0 ? "Now" : season(hover)}</p>
          {series.map((s) => {
            const v = s.p.find((q) => q.i === hover)?.v;
            return <TipRow key={s.name} k={s.name} v={v != null ? Math.round(v) : "–"} colour={s.c} />;
          })}
        </Tip>
      )}
    </div>
  );
}
