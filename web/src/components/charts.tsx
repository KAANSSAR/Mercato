// Small SVG charts, rendered on the server: no chart library and no client JavaScript.
import { eur } from "@/lib/format";

const AXES: { key: string; label: string }[] = [
  { key: "output", label: "Output" },
  { key: "impact", label: "Impact" },
  { key: "defence", label: "Defence" },
  { key: "minutes", label: "Minutes" },
  { key: "opposition", label: "Opposition" },
  { key: "team_level", label: "Team level" },
];

/** The six rating components as a hexagon, each a percentile against his position. */
export function Radar({ values, colour }: { values: Record<string, unknown>; colour: string }) {
  const size = 300, c = size / 2, r = 100;
  const point = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v];
  };
  const vals = AXES.map((a) => {
    const v = Number(values[a.key]);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
  });
  const shape = vals.map((v, i) => point(i, v / 100).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[320px]" role="img"
      aria-label="Rating components compared with players in the same position">
      {[0.25, 0.5, 0.75, 1].map((s) => (
        <polygon key={s} points={AXES.map((_, i) => point(i, s).join(",")).join(" ")}
          fill="none" stroke="var(--line)" strokeWidth={1} />
      ))}
      {AXES.map((_, i) => {
        const [x, y] = point(i, 1);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" strokeWidth={1} />;
      })}
      <polygon points={shape} fill={colour} fillOpacity={0.35} stroke={colour} strokeWidth={2} />
      {AXES.map((a, i) => {
        const [x, y] = point(i, 1.27);
        return (
          <g key={a.key}>
            <text x={x} y={y - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">{a.label}</text>
            <text x={x} y={y + 9} textAnchor="middle" fontSize={12} fontWeight={600}
              fill="var(--text)" fontFamily="var(--font-mono)">{Math.round(vals[i])}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Rating now and projected for the next six seasons. */
export function Projection({ now, next, colour, startYear }:
    { now: number | null; next: (number | null)[]; colour: string; startYear: number }) {
  const pts = [now, ...next].map((v, i) => ({ i, v }))
    .filter((p): p is { i: number; v: number } => p.v != null && Number.isFinite(p.v));
  if (pts.length < 2) return <p className="text-sm text-muted">Not enough minutes to project yet.</p>;
  const w = 520, h = 230, padX = 34, padY = 26;
  const x = (i: number) => padX + (i * (w - 2 * padX)) / 6;
  const y = (v: number) => padY + ((100 - v) * (h - 2 * padY)) / 100;
  const line = pts.map((p) => `${x(p.i)},${y(p.v)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img"
      aria-label="Rating now and projected for the next six seasons">
      {[25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line x1={padX} x2={w - padX} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeDasharray="3 4" />
          <text x={6} y={y(g) + 4} fontSize={10} fill="var(--dim)" fontFamily="var(--font-mono)">{g}</text>
        </g>
      ))}
      <polyline points={line} fill="none" stroke={colour} strokeWidth={2.5} />
      {pts.map((p) => (
        <g key={p.i}>
          <circle cx={x(p.i)} cy={y(p.v)} r={p.i === 0 ? 5 : 3.5}
            fill={p.i === 0 ? colour : "var(--bg)"} stroke={colour} strokeWidth={2} />
          <text x={x(p.i)} y={y(p.v) - 10} textAnchor="middle" fontSize={11} fill="var(--text)"
            fontFamily="var(--font-mono)">{Math.round(p.v)}</text>
          <text x={x(p.i)} y={h - 4} textAnchor="middle" fontSize={10} fill="var(--dim)"
            fontFamily="var(--font-mono)">
            {p.i === 0 ? "Now" : `${String(startYear + p.i).slice(2)}/${String(startYear + p.i + 1).slice(2)}`}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Transfermarkt's value over time, with Mercato's value today for comparison. */
export function ValueHistory({ history, mercato, colour }:
    { history: { date: string; value: number }[]; mercato: number | null; colour: string }) {
  if (history.length < 2) return <p className="text-sm text-muted">No value history yet.</p>;
  const w = 1100, h = 260, padL = 64, padR = 16, padY = 22;
  const t = history.map((p) => new Date(p.date).getTime());
  const t0 = Math.min(...t), t1 = Math.max(...t);
  const top = Math.max(...history.map((p) => p.value), mercato ?? 0) * 1.08;
  const x = (ms: number) => padL + ((ms - t0) / Math.max(1, t1 - t0)) * (w - padL - padR);
  const y = (v: number) => padY + (1 - v / top) * (h - 2 * padY);
  const path = history.map((p, i) => `${i ? "L" : "M"}${x(t[i])},${y(p.value)}`).join(" ");
  const area = `${path} L${x(t1)},${y(0)} L${x(t0)},${y(0)} Z`;
  const years = [...new Set(history.map((p) => p.date.slice(0, 4)))];
  const ticks = [0.25, 0.5, 0.75, 1].map((f) => top * f / 1.08);
  return (
    <svg viewBox={`0 0 ${w} ${h + 18}`} className="h-auto w-full" role="img"
      aria-label="Transfermarkt value over time, with Mercato's value today">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="3 4" />
          <text x={padL - 8} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--dim)"
            fontFamily="var(--font-mono)">{eur(v)}</text>
        </g>
      ))}
      <path d={area} fill="var(--muted)" fillOpacity={0.08} />
      <path d={path} fill="none" stroke="var(--muted)" strokeWidth={2} />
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
    </svg>
  );
}

/** Where the value sits in its range, with Transfermarkt's value marked. */
export function RangeBar({ p10, p50, p90, tm, colour }:
    { p10: number | null; p50: number | null; p90: number | null; tm: number | null; colour: string }) {
  if (p10 == null || p50 == null || p90 == null) return null;
  const hi = Math.max(p90, tm ?? 0) * 1.05;
  const pct = (v: number) => `${(v / hi) * 100}%`;
  return (
    <div className="mt-4">
      <div className="relative h-2 rounded-full bg-panel-2">
        <div className="absolute inset-y-0 rounded-full" style={{ left: pct(p10), width: `calc(${pct(p90)} - ${pct(p10)})`, background: colour, opacity: 0.45 }} />
        <div className="absolute -top-1 h-4 w-1 rounded-full" style={{ left: pct(p50), background: colour }} />
        {tm != null && (
          <div className="absolute -top-1.5 h-5 w-0.5 bg-text" style={{ left: pct(tm) }} title={`Transfermarkt ${eur(tm)}`} />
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
