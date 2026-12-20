// "How we got here": the steps from a typical regular to his value, and the numbers behind
// each part of his rating. Everything comes from the model's own run; nothing is generated.

import type { Breakdown } from "@/lib/data";
import { AXIS, axesFor } from "@/lib/components";
import { better, PART_STATS, STAT, startLabel, statValue, stepText, summary } from "@/lib/explain";
import { eur } from "@/lib/format";

type Ctx = { age: number | null; league: string | null; club: string | null; group: string | null };

function signed(x: number) {
  if (Math.abs(x) < 50_000) return "±€0m";
  return `${x > 0 ? "+" : "−"}${eur(Math.abs(x))}`;
}

/** The value as a ladder: start, each step, end. Bars share one scale so their lengths
 *  compare. */
export function ValueBreakdown({ b, ctx, name, components, colour, viewLabel }: {
  b: Breakdown; ctx: Ctx; name: string; components: Record<string, unknown>; colour: string;
  viewLabel: string;
}) {
  const kept = b.steps.filter(([, x]) => Math.abs(x) >= 50_000);
  const ends = kept.reduce<number[]>((acc, [, x]) => [...acc, acc[acc.length - 1] + x], [b.start]);
  const steps = kept.map(([k, x], i) => ({ k, x, from: ends[i], to: ends[i + 1] }));
  const top = Math.max(...ends, b.end, 1);
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / top) * 100))}%`;
  return (
    <div>
      <p className="text-sm text-muted">{summary(name, ctx.group, b, components, ctx)}</p>
      <ol className="mt-5 space-y-3 text-sm">
        <li>
          <div className="flex items-baseline justify-between gap-3">
            <span>{startLabel(ctx.group, b.age_ref)}</span>
            <span className="num">{eur(b.start)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-panel-2">
            <div className="h-full rounded-full bg-dim" style={{ width: pct(b.start) }} />
          </div>
        </li>
        {steps.map(({ k, x, from, to }) => {
          const t = stepText(k, ctx);
          const lo = Math.min(from, to);
          return (
            <li key={k}>
              <div className="flex items-baseline justify-between gap-3">
                <span>{t.label}</span>
                <span className={`num ${x > 0 ? "text-up" : "text-down"}`}>{signed(x)}</span>
              </div>
              <div className="relative mt-1 h-2 rounded-full bg-panel-2">
                <div className="absolute inset-y-0 rounded-full"
                  style={{ left: pct(lo), width: `calc(${pct(Math.abs(x))})`,
                           background: x > 0 ? "var(--color-up, #4ade80)" : "var(--color-down, #f87171)",
                           opacity: 0.85 }} />
              </div>
              <p className="mt-1 text-xs text-dim">{t.about}</p>
            </li>
          );
        })}
        <li className="border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-3 font-semibold">
            <span>{viewLabel}</span>
            <span className="num">{eur(b.end)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-panel-2">
            <div className="h-full rounded-full" style={{ width: pct(b.end), background: colour }} />
          </div>
        </li>
      </ol>
    </div>
  );
}

/** Each part of his rating: what it measures, his percentile, and the numbers behind it. */
export function RatingParts({ components, inputs, group, colour }: {
  components: Record<string, unknown>; inputs: Record<string, [number, number]>;
  group: string | null; colour: string;
}) {
  const axes = axesFor(components, group);
  return (
    <ul className="space-y-4 text-sm">
      {axes.map((a) => {
        const p = Number(components[a.key]);
        const stats = (PART_STATS[a.key] ?? []).filter((s) => inputs[s]);
        return (
          <li key={a.key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{AXIS[a.key]?.label ?? a.key}</span>
              <span className="num text-muted">{Number.isFinite(p) ? `better than ${Math.round(p)}%` : "–"}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-panel-2">
              <div className="h-full rounded-full" style={{ width: `${Number.isFinite(p) ? p : 0}%`, background: colour }} />
            </div>
            <p className="mt-1 text-xs text-dim">{a.about}</p>
            {stats.length > 0 && (
              <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                {stats.map((s) => (
                  <div key={s} className="flex justify-between gap-2">
                    <dt className="text-muted">{STAT[s].label}</dt>
                    <dd className="num whitespace-nowrap">
                      {statValue(s, inputs[s][0])}
                      <span className="text-dim"> · {better(s, inputs[s][1])}th</span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ul>
  );
}
