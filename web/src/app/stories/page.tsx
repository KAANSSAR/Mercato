import type { Metadata } from "next";
import Link from "next/link";
import { STORIES } from "@/lib/stories";

export const metadata: Metadata = {
  title: "Stories",
  description: "Data stories from Mercato: the most valuable footballers since 2017, which clubs overpay, and more.",
};

export default function StoriesPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <p className="label">Stories</p>
      <h1 className="display mt-1 text-5xl">What the numbers say</h1>
      <p className="mt-4 max-w-2xl text-sm text-muted">
        Short reads from nearly a decade of Mercato values and the fees clubs actually paid.
        Each one has an image ready to share.
      </p>
      <div className="rise mt-8 grid gap-4 sm:grid-cols-2">
        {STORIES.map((s) => (
          <Link key={s.slug} href={`/stories/${s.slug}`} className="card link-card flex flex-col p-6">
            <p className="label text-accent">{s.kicker}</p>
            <h2 className="display mt-2 text-3xl">{s.title}</h2>
            <p className="mt-3 text-sm text-muted">{s.dek}</p>
            <span className="mt-5 text-sm text-text">Read →</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
