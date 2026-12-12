import { shortDate } from "@/lib/format";

export type AsOfItem = { label: string; date: string | null };

// A date counts as behind when it's more than 45 days older than the newest date shown, so
// a club last confirmed by the frozen July 2026 dataset stands out next to tonight's values.
// Compared against each other, not the clock, so the page can still be built ahead.
const BEHIND_DAYS = 45;

/** "Accurate as of" for a page: when each part of what's shown was last confirmed. */
export function AsOf({ items, className = "" }: { items: AsOfItem[]; className?: string }) {
  const shown = items.filter((i) => i.date);
  if (!shown.length) return null;
  const newest = Math.max(...shown.map((i) => new Date(i.date!).getTime()));
  const behind = (d: string) => newest - new Date(d).getTime() > BEHIND_DAYS * 86_400_000;
  const anyBehind = shown.some((i) => behind(i.date!));
  return (
    <div className={`text-xs ${className}`}>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="label">Accurate as of</span>
        {shown.map((i) => (
          <span key={i.label} className={`flex items-center gap-1.5 ${behind(i.date!) ? "text-warn" : "text-muted"}`}>
            {behind(i.date!) && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-warn" />}
            {i.label} <span className="num">{shortDate(i.date)}</span>
          </span>
        ))}
      </p>
      {anyBehind && (
        <p className="mt-1 text-dim">
          Dates in amber are behind: squads refresh from Bzzoiro Sports Data every day, and
          this one hasn&apos;t been confirmed lately, so a recent transfer may be missing.
        </p>
      )}
    </div>
  );
}
