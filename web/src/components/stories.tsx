import Link from "next/link";
import type { ReactNode } from "react";
import type { Story } from "@/lib/stories";

/** A story's opening: kicker, headline, dek, and the image to share. */
export function StoryHead({ s, children }: { s: Story; children?: ReactNode }) {
  return (
    <header>
      <Link href="/stories" className="label hover:text-text">← Stories</Link>
      <p className="label mt-6 text-accent">{s.kicker}</p>
      <h1 className="display mt-1 text-4xl sm:text-6xl">{s.title}</h1>
      <p className="mt-4 max-w-2xl text-muted">{s.dek}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <a href={`/stories/${s.slug}/card`} download={`mercato-${s.slug}.png`} className="chip py-1">
          Download the image
        </a>
        {children}
      </div>
    </header>
  );
}

export function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="display text-3xl">{title}</h2>
      {note && <p className="mt-2 max-w-3xl text-sm text-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A horizontal bar from zero, or from the middle when values go both ways. */
export function Bar({ value, max, colour, both = false }:
    { value: number; max: number; colour: string; both?: boolean }) {
  const w = Math.min(1, Math.abs(value) / (max || 1)) * (both ? 50 : 100);
  const left = both ? (value >= 0 ? 50 : 50 - w) : 0;
  return (
    <div className="relative h-2.5 w-full rounded-full bg-panel-2">
      {both && <div className="absolute inset-y-0 left-1/2 w-px bg-line" />}
      <div className="absolute inset-y-0 rounded-full" style={{ left: `${left}%`, width: `${w}%`, background: colour }} />
    </div>
  );
}

export function Empty() {
  return (
    <div className="card mt-8 p-6 text-sm text-muted">
      The history behind this story fills in with the next monthly model run. Check back soon.
    </div>
  );
}
