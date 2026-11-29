"use client";
// Interactive SVG charts: hover (or tap) anywhere on a chart for the numbers under the
// pointer. Drawn by hand, no chart library: the data is small and the look is ours.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { eur, shortDate } from "@/lib/format";
import { EASE, useInView } from "./in-view";

// ---------------------------------------------------------------- shared bits

/** Pointer position in the SVG's own viewBox units. */
export function useSvgPointer(w: number, h: number) {
  const ref = useRef<SVGSVGElement>(null);
  const at = (e: React.PointerEvent): [number, number] | null => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !r.width) return null;
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h];
  };
  return { ref, at };
}

/** A tooltip pinned to a point in the chart, given as fractions of its width and height.
 * It flips to the left of the point past the middle, so it never runs off the card. */
export function Tip({ x, y, children, below = false }:
    { x: number; y: number; children: ReactNode; below?: boolean }) {
  const right = x > 0.6;
  return (
    <div className="pointer-events-none absolute z-10 min-w-[120px] rounded-lg border border-line bg-bg/95 px-3 py-2 text-xs shadow-xl shadow-black/40 backdrop-blur"
      style={{
        left: `${x * 100}%`, top: `${y * 100}%`,
        transform: `translate(${right ? "calc(-100% - 12px)" : "12px"}, ${below ? "8px" : "-50%"})`,
      }}>
      {children}
    </div>
  );
}

export function TipRow({ k, v, colour }: { k: string; v: ReactNode; colour?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 whitespace-nowrap">
      <span className="flex items-center gap-1.5 text-muted">
        {colour && <span className="h-2 w-2 rounded-full" style={{ background: colour }} />}
        {k}
      </span>
      <span className="num text-text">{v}</span>
    </div>
  );
}

const ordinal = (n: number) => {
  const r = Math.round(n), t = r % 100;
  const s = t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][r % 10] ?? "th";
  return `${r}${s}`;
};

// ---------------------------------------------------------------- radar

const AXES: { key: string; label: string; about: string }[] = [
  { key: "output", label: "Output", about: "Goals and assists per 90, for match difficulty and league" },
  { key: "impact", label: "Impact", about: "Team results with him on, against what Elo expected" },
  { key: "defence", label: "Defence", about: "Goals conceded with him on, against what Elo expected" },
  { key: "minutes", label: "Minutes", about: "Share of his team's minutes this season" },
  { key: "opposition", label: "Opposition", about: "How strong the teams he played against were" },
  { key: "team_level", label: "Team level", about: "How strong his own team is" },
];

/** The six rating components as a hexagon, each a percentile against his position. The
 * dashed ring is the 50th percentile: the typical regular in his position. */
export function Radar({ values, colour }: { values: Record<string, unknown>; colour: string }) {
  const size = 300, c = size / 2, r = 100;
  const { ref, at } = useSvgPointer(size, size);
  const [hover, setHover] = useState<number | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  // the shape grows out of the centre each time it scrolls into view
  const grow = { transformBox: "view-box" as const, transformOrigin: `${size / 2}px ${size / 2}px`,
                 transform: inView ? "scale(1)" : "scale(0)", transition: `transform 1s ${EASE}` };
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
  const point = (i: number, v: number) => [c + Math.cos(angle(i)) * r * v, c + Math.sin(angle(i)) * r * v];
  const vals = AXES.map((a) => {
    const v = Number(values[a.key]);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
  });
  const shape = vals.map((v, i) => point(i, v / 100).join(",")).join(" ");

  function onMove(e: React.PointerEvent) {
    const p = at(e);
    if (!p) return;
    const dx = p[0] - c, dy = p[1] - c;
    if (Math.hypot(dx, dy) > r * 1.45) return setHover(null);
    // the nearest spoke by angle
    const a = Math.atan2(dy, dx) + Math.PI / 2;
    const i = Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / AXES.length)) % AXES.length;
    setHover(i);
  }

  const tipAt = hover != null ? point(hover, Math.max(0.35, vals[hover] / 100)) : null;
  return (
    <div ref={viewRef} className="relative w-full max-w-[340px]">
      <svg ref={ref} viewBox={`0 0 ${size} ${size}`} className="h-auto w-full touch-none select-none"
        role="img" aria-label="Rating components compared with players in the same position"
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        {[0.25, 0.75, 1].map((s) => (
          <polygon key={s} points={AXES.map((_, i) => point(i, s).join(",")).join(" ")}
            fill="none" stroke="var(--line)" strokeWidth={1} />
        ))}
        <polygon points={AXES.map((_, i) => point(i, 0.5).join(",")).join(" ")}
          fill="none" stroke="var(--dim)" strokeWidth={1} strokeDasharray="3 4" />
        {AXES.map((_, i) => {
          const [x, y] = point(i, 1);
          return <line key={i} x1={c} y1={c} x2={x} y2={y}
            stroke={hover === i ? "var(--muted)" : "var(--line)"} strokeWidth={1} />;
        })}
        <g style={grow}>
          <polygon points={shape} fill={colour} fillOpacity={0.3} stroke={colour} strokeWidth={2}
            strokeLinejoin="round" />
          {vals.map((v, i) => {
            const [x, y] = point(i, v / 100);
            return <circle key={i} cx={x} cy={y} r={hover === i ? 5.5 : 3} fill={colour}
              stroke="var(--bg)" strokeWidth={1.5} />;
          })}
        </g>
        {AXES.map((a, i) => {
          const [x, y] = point(i, 1.27);
          const on = hover === i;
          return (
            <g key={a.key} opacity={hover == null || on ? 1 : 0.55}>
              <text x={x} y={y - 6} textAnchor="middle" fontSize={11}
                fill={on ? "var(--text)" : "var(--muted)"}>{a.label}</text>
              <text x={x} y={y + 9} textAnchor="middle" fontSize={12} fontWeight={600}
                fill="var(--text)" fontFamily="var(--font-mono)">{Math.round(vals[i])}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && tipAt && (
        <Tip x={tipAt[0] / size} y={tipAt[1] / size}>
          <div className="w-[190px]">
            <p className="font-semibold text-text">{AXES[hover].label}</p>
            <p className="num mt-0.5 whitespace-nowrap" style={{ color: colour }}>{ordinal(vals[hover])} percentile</p>
            <p className="mt-1 text-muted">{AXES[hover].about}</p>
          </div>
        </Tip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- projection

/** Rating now and projected for the next six seasons. */
export function Projection({ now, next, colour, startYear, age }:
    { now: number | null; next: (number | null)[]; colour: string; startYear: number;
      age: number | null }) {
  const w = 520, h = 230, padX = 34, padY = 26;
  const { ref, at } = useSvgPointer(w, h);
  const [hover, setHover] = useState<number | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  const pts = [now, ...next].map((v, i) => ({ i, v }))
    .filter((p): p is { i: number; v: number } => p.v != null && Number.isFinite(p.v));
  if (pts.length < 2) return <p className="text-sm text-muted">Not enough minutes to project yet.</p>;
  const x = (i: number) => padX + (i * (w - 2 * padX)) / 6;
  const y = (v: number) => padY + ((100 - v) * (h - 2 * padY)) / 100;
  const line = pts.map((p) => `${x(p.i)},${y(p.v)}`).join(" ");
  const area = `${line} ${x(pts[pts.length - 1].i)},${y(0)} ${x(pts[0].i)},${y(0)}`;
  const season = (i: number) => `${startYear + i}/${String(startYear + i + 1).slice(2)}`;
  const gid = `proj-${colour.replace(/[^a-z0-9]/gi, "")}`;

  function onMove(e: React.PointerEvent) {
    const p = at(e);
    if (!p) return;
    let best = pts[0];
    for (const q of pts) if (Math.abs(x(q.i) - p[0]) < Math.abs(x(best.i) - p[0])) best = q;
    setHover(best.i);
  }

  const hp = pts.find((p) => p.i === hover);
  return (
    <div ref={viewRef} className="relative">
      <svg ref={ref} viewBox={`0 0 ${w} ${h}`} className="h-auto w-full touch-none select-none" role="img"
        aria-label="Rating now and projected for the next six seasons"
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={colour} stopOpacity={0.28} />
            <stop offset="1" stopColor={colour} stopOpacity={0} />
          </linearGradient>
        </defs>
        {[25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={padX} x2={w - padX} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={6} y={y(g) + 4} fontSize={10} fill="var(--dim)" fontFamily="var(--font-mono)">{g}</text>
          </g>
        ))}
        <polygon points={area} fill={`url(#${gid})`}
          style={{ opacity: inView ? 1 : 0, transition: `opacity 1s ${EASE} 0.5s` }} />
        {hp && <line x1={x(hp.i)} x2={x(hp.i)} y1={padY - 8} y2={h - padY} stroke="var(--dim)" strokeWidth={1} />}
        <polyline points={line} fill="none" stroke={colour} strokeWidth={2.5} strokeLinejoin="round"
          pathLength={1} strokeDasharray={1} strokeDashoffset={inView ? 0 : 1}
          style={{ transition: `stroke-dashoffset 1.4s ${EASE}` }} />
        {pts.map((p) => (
          <g key={p.i} style={{ opacity: inView ? 1 : 0, transition: `opacity 0.4s ${(p.i / 6) * 1.2}s` }}>
            <circle cx={x(p.i)} cy={y(p.v)} r={p.i === hover ? 6 : p.i === 0 ? 5 : 3.5}
              fill={p.i === 0 || p.i === hover ? colour : "var(--bg)"} stroke={colour} strokeWidth={2} />
            {p.i !== hover && (
              <text x={x(p.i)} y={y(p.v) - 10} textAnchor="middle" fontSize={11} fill="var(--text)"
                fontFamily="var(--font-mono)">{Math.round(p.v)}</text>
            )}
            <text x={x(p.i)} y={h - 4} textAnchor="middle" fontSize={10}
              fill={p.i === hover ? "var(--text)" : "var(--dim)"} fontFamily="var(--font-mono)">
              {p.i === 0 ? "Now" : season(p.i).slice(2)}
            </text>
          </g>
        ))}
      </svg>
      {hp && (
        <Tip x={x(hp.i) / w} y={y(hp.v) / h}>
          <p className="font-semibold text-text">{hp.i === 0 ? `${season(0)} (now)` : season(hp.i)}</p>
          <div className="mt-1 space-y-0.5">
            <TipRow k="Rating" v={hp.v.toFixed(1)} colour={colour} />
            {age != null && <TipRow k="Age" v={age + hp.i} />}
            {hp.i > 0 && pts[0].i === 0 && (
              <TipRow k="vs now" v={`${hp.v >= pts[0].v ? "+" : "−"}${Math.abs(hp.v - pts[0].v).toFixed(1)}`} />
            )}
          </div>
        </Tip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- value history

const SPANS = [
  { key: "all", label: "All", years: 99 },
  { key: "5y", label: "5Y", years: 5 },
  { key: "2y", label: "2Y", years: 2 },
] as const;

/** Transfermarkt's value over time, with Mercato's value today for comparison. Hover for
 * a crosshair with the value on that date. */
export function ValueHistory({ history, mercato, colour }:
    { history: { date: string; value: number }[]; mercato: number | null; colour: string }) {
  const w = 1100, h = 260, padL = 64, padR = 16, padY = 22;
  const { ref, at } = useSvgPointer(w, h + 18);
  const [span, setSpan] = useState<(typeof SPANS)[number]["key"]>("all");
  const [hover, setHover] = useState<number | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();

  const data = useMemo(() => {
    const years = SPANS.find((s) => s.key === span)!.years;
    if (!history.length) return history;
    const last = new Date(history[history.length - 1].date);
    const from = new Date(last); from.setFullYear(last.getFullYear() - years);
    const cut = history.filter((p) => new Date(p.date) >= from);
    return cut.length >= 2 ? cut : history.slice(-2);
  }, [history, span]);

  if (history.length < 2) return <p className="text-sm text-muted">No value history yet.</p>;
  const t = data.map((p) => new Date(p.date).getTime());
  const t0 = Math.min(...t), t1 = Math.max(...t);
  const top = Math.max(...data.map((p) => p.value), mercato ?? 0) * 1.08;
  const x = (ms: number) => padL + ((ms - t0) / Math.max(1, t1 - t0)) * (w - padL - padR);
  const y = (v: number) => padY + (1 - v / top) * (h - 2 * padY);
  // a step line: a Transfermarkt value holds until the next update
  const path = data.map((p, i) => i ? `H${x(t[i])} V${y(p.value)}` : `M${x(t[i])},${y(p.value)}`).join(" ");
  const area = `${path} L${x(t1)},${y(0)} L${x(t0)},${y(0)} Z`;
  const years = [...new Set(data.map((p) => p.date.slice(0, 4)))];
  const ticks = [0.25, 0.5, 0.75, 1].map((f) => (top * f) / 1.08);
  const peak = data.reduce((m, p) => (p.value > m.value ? p : m), data[0]);

  function onMove(e: React.PointerEvent) {
    const p = at(e);
    if (!p) return;
    // the value in force at the pointer's date
    const ms = t0 + ((p[0] - padL) / (w - padL - padR)) * (t1 - t0);
    let i = 0;
    while (i + 1 < t.length && t[i + 1] <= ms) i++;
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  const hp = hover != null ? data[hover] : null;
  const hx = hover != null ? Math.min(x(t[hover]) + 0, w - padR) : 0;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-4">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-muted" />Transfermarkt</span>
          {mercato != null && (
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4" style={{ background: colour }} />Mercato today
            </span>
          )}
          <span>Peak <span className="num text-text">{eur(peak.value)}</span> ({shortDate(peak.date)})</span>
        </div>
        <div className="flex gap-1">
          {SPANS.map((s) => (
            <button key={s.key} type="button" onClick={() => setSpan(s.key)}
              className={`chip ${span === s.key ? "border-text text-text" : "hover:text-text"}`}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div ref={viewRef} className="relative">
        <svg ref={ref} viewBox={`0 0 ${w} ${h + 18}`} className="h-auto w-full touch-none select-none" role="img"
          aria-label="Transfermarkt value over time, with Mercato's value today"
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="3 4" />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--dim)"
                fontFamily="var(--font-mono)">{eur(v)}</text>
            </g>
          ))}
          <path d={area} fill="var(--muted)" fillOpacity={0.08}
            style={{ opacity: inView ? 1 : 0, transition: `opacity 1s ${EASE} 0.6s` }} />
          <path d={path} fill="none" stroke="var(--muted)" strokeWidth={2} strokeLinejoin="round"
            pathLength={1} strokeDasharray={1} strokeDashoffset={inView ? 0 : 1}
            style={{ transition: `stroke-dashoffset 1.6s ${EASE}` }} />
          {mercato != null && (
            <g>
              <line x1={padL} x2={w - padR} y1={y(mercato)} y2={y(mercato)} stroke={colour}
                strokeWidth={1.5} strokeDasharray="6 4" />
              <circle cx={x(t1)} cy={y(mercato)} r={5} fill={colour} />
              <text x={w - padR} y={y(mercato) - 10} textAnchor="end" fontSize={13} fill={colour}
                fontFamily="var(--font-mono)">Mercato {eur(mercato)}</text>
            </g>
          )}
          {years.map((yr) => {
            const ms = new Date(`${yr}-01-01`).getTime();
            if (ms < t0 || ms > t1) return null;
            return <text key={yr} x={x(ms)} y={h + 14} textAnchor="middle" fontSize={12} fill="var(--dim)"
              fontFamily="var(--font-mono)">{yr}</text>;
          })}
          {hp && (
            <g>
              <line x1={hx} x2={hx} y1={padY} y2={h - padY} stroke="var(--dim)" strokeWidth={1} />
              <line x1={padL} x2={w - padR} y1={y(hp.value)} y2={y(hp.value)} stroke="var(--dim)"
                strokeWidth={1} strokeOpacity={0.5} />
              <circle cx={hx} cy={y(hp.value)} r={5.5} fill="var(--text)" stroke="var(--bg)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hp && (
          <Tip x={hx / w} y={y(hp.value) / (h + 18)}>
            <p className="font-semibold text-text">{shortDate(hp.date)}</p>
            <div className="mt-1 space-y-0.5">
              <TipRow k="Transfermarkt" v={eur(hp.value)} colour="var(--muted)" />
              {hover! > 0 && (
                <TipRow k="Change" v={(() => {
                  const g = hp.value / data[hover! - 1].value - 1;
                  return `${g >= 0 ? "+" : "−"}${Math.round(Math.abs(g) * 100)}%`;
                })()} />
              )}
              {mercato != null && <TipRow k="Mercato today" v={eur(mercato)} colour={colour} />}
            </div>
          </Tip>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- range bar

/** Where the value sits in its range, with Transfermarkt's value marked. Hover a marker. */
export function RangeBar({ p10, p50, p90, tm, colour }:
    { p10: number | null; p50: number | null; p90: number | null; tm: number | null; colour: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  if (p10 == null || p50 == null || p90 == null) return null;
  const hi = Math.max(p90, tm ?? 0) * 1.05;
  const f = (v: number) => v / hi;
  const marks = [
    { key: "p10", v: p10, label: "Low end (1 in 10 below)" },
    { key: "p50", v: p50, label: "Mercato value" },
    { key: "p90", v: p90, label: "High end (1 in 10 above)" },
    ...(tm != null ? [{ key: "tm", v: tm, label: "Transfermarkt" }] : []),
  ];
  const hm = marks.find((m) => m.key === hover);
  return (
    <div ref={viewRef} className="mt-4">
      <div className="relative h-2 rounded-full bg-panel-2" onPointerLeave={() => setHover(null)}>
        <div className="absolute inset-y-0 rounded-full" onPointerEnter={() => setHover("range")}
          style={{ left: `${f(p10) * 100}%`, width: `${(f(p90) - f(p10)) * 100}%`, background: colour, opacity: hover === "range" ? 0.65 : 0.45,
                   transformOrigin: "left", transform: inView ? "scaleX(1)" : "scaleX(0)",
                   transition: `transform 1.1s ${EASE}, opacity 0.2s` }} />
        {marks.map((m) => (
          <button key={m.key} type="button" aria-label={`${m.label}: ${eur(m.v)}`}
            onPointerEnter={() => setHover(m.key)} onFocus={() => setHover(m.key)} onBlur={() => setHover(null)}
            className="absolute -top-2 h-6 w-4 -translate-x-1/2 cursor-default"
            style={{ left: `${f(m.v) * 100}%` }}>
            {m.key === "p50" && <span className="mx-auto block h-4 w-1 rounded-full" style={{ background: colour }} />}
            {m.key === "tm" && <span className="mx-auto block h-5 w-0.5 bg-text" />}
          </button>
        ))}
        {hm && (
          <Tip x={f(hm.v)} y={0.5} below>
            <TipRow k={hm.label} v={eur(hm.v)} colour={hm.key === "tm" ? "var(--text)" : colour} />
          </Tip>
        )}
        {hover === "range" && (
          <Tip x={(f(p10) + f(p90)) / 2} y={0.5} below>
            <p className="text-muted">8 in 10 chance he&apos;s worth</p>
            <p className="num text-text">{eur(p10)} to {eur(p90)}</p>
          </Tip>
        )}
      </div>
      <div className="num mt-2 flex justify-between text-xs text-dim">
        <span>{eur(p10)}</span>
        <span>likely range</span>
        <span>{eur(p90)}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- value split

/** The value split into this season's level and the seasons ahead. Hover a part. */
export function ValueSplit({ now, ahead, colour }: { now: number; ahead: number; colour: string }) {
  const [hover, setHover] = useState<"now" | "ahead" | null>(null);
  const { ref: viewRef, inView } = useInView<HTMLDivElement>();
  const total = now + ahead;
  const parts = [
    { key: "now" as const, v: now, label: "This season's level", opacity: 1 },
    { key: "ahead" as const, v: ahead, label: "Seasons ahead", opacity: 0.45 },
  ];
  return (
    <div ref={viewRef}>
      <div className="relative flex h-3 rounded-full bg-panel-2" onPointerLeave={() => setHover(null)}>
        {parts.map((p, i) => (
          <div key={p.key} onPointerEnter={() => setHover(p.key)}
            className={`h-full ${i === 0 ? "rounded-l-full" : "rounded-r-full"}`}
            style={{ width: `${(p.v / total) * 100}%`, background: colour,
                     opacity: hover && hover !== p.key ? p.opacity * 0.5 : p.opacity,
                     transformOrigin: "left", transform: inView ? "scaleX(1)" : "scaleX(0)",
                     transition: `transform 0.8s ${EASE} ${i * 0.5}s, opacity 0.2s` }} />
        ))}
        {hover && (
          <Tip x={hover === "now" ? now / total / 2 : (now + ahead / 2) / total} y={0.5} below>
            <TipRow k={parts.find((p) => p.key === hover)!.label}
              v={eur(parts.find((p) => p.key === hover)!.v)} colour={colour} />
            <p className="num mt-0.5 text-right text-muted">
              {Math.round((parts.find((p) => p.key === hover)!.v / total) * 100)}% of the value
            </p>
          </Tip>
        )}
      </div>
      <div className="num mt-2 flex justify-between text-xs text-muted">
        <span>This season&apos;s level {eur(now)}</span>
        <span>Seasons ahead {eur(ahead)}</span>
      </div>
    </div>
  );
}
