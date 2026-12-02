"use client";
/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { Hit } from "@/app/api/search/route";
import { initials } from "@/lib/format";

const TABS = [
  { key: "all", label: "All" },
  { key: "player", label: "Players" },
  { key: "club", label: "Clubs" },
  { key: "country", label: "Countries" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const KIND_LABEL: Record<Hit["kind"], string> = { player: "Player", club: "Club", country: "Country" };

/** Search with suggestions as you type, labelled Player, Club or Country. Enter on a
 * suggestion opens it; Enter with nothing picked goes to the full results page.
 * pickPlayer turns it into a player picker (Twin Finder, Compare): players only, and a pick
 * goes to that URL with {id} replaced by the player's id. */
export function SearchBox({ placeholder = "Search players, clubs, countries", big = false,
                            shortcut = false, dropUp = false, pickPlayer }:
    { placeholder?: string; big?: boolean; shortcut?: boolean; dropUp?: boolean;
      pickPlayer?: string }) {
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [tab, setTab] = useState<Tab>("all");
  const [loading, setLoading] = useState(false);

  // fetch suggestions, 150ms after the last keystroke; a newer query cancels an older one
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        const j = (await r.json()) as { hits: Hit[] };
        setHits(j.hits);
        setActive(-1);
      } catch {
        /* aborted or offline: keep what's shown */
      } finally {
        if (!ctl.signal.aborted) setLoading(false);
      }
    }, 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  // close on a click outside
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  // Cmd or Ctrl + K focuses the header search, like FotMob and Sofascore
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const pool = pickPlayer
    ? hits.filter((h) => h.kind === "player").map((h) => ({ ...h, href: pickPlayer.replace("{id}", String(h.id)) }))
    : hits;
  const shown = q.trim().length < 2 ? [] : tab === "all" ? pool : pool.filter((h) => h.kind === tab);
  const counts = Object.fromEntries(TABS.map((t) =>
    [t.key, t.key === "all" ? hits.length : hits.filter((h) => h.kind === t.key).length]));

  // picking a result leaves the box empty, so coming back to a page (even through the
  // back button, which keeps the page as it was) doesn't show the last search
  function go(href: string) {
    setOpen(false);
    setQ("");
    setHits([]);
    setActive(-1);
    input.current?.blur();
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(shown.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0 && shown[active]) go(shown[active].href);
      else if (pickPlayer && shown[0]) go(shown[0].href);
      else if (!pickPlayer && q.trim().length >= 2) go(`/search?q=${encodeURIComponent(q.trim())}`);
    } else if (e.key === "Escape") {
      setOpen(false);
      input.current?.blur();
    }
  }

  const showPanel = open && q.trim().length >= 2;

  return (
    <div ref={box} className="relative w-full">
      <div className="relative">
        <svg aria-hidden viewBox="0 0 20 20" className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-dim ${big ? "left-5 h-5 w-5" : "left-3.5 h-4 w-4"}`}>
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input ref={input} type="search" value={q} placeholder={placeholder} autoComplete="off"
          role="combobox" aria-expanded={showPanel} aria-controls={listId} aria-autocomplete="list"
          aria-label="Search players, clubs and countries"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
          className={`w-full rounded-full border border-line bg-panel text-text placeholder:text-dim focus:border-accent focus:outline-none ${big ? "py-3.5 pl-13 pr-5 text-base" : "py-2 pl-10 pr-12 text-base sm:text-sm"}`} />
        {shortcut && !q && (
          <kbd className="num pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 text-[11px] text-dim sm:block">⌘K</kbd>
        )}
      </div>

      {showPanel && (
        <div className={`absolute left-0 right-0 z-40 min-w-[300px] ${dropUp ? "bottom-full mb-2" : "top-full mt-2"} overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl shadow-black/50`}>
          {!pickPlayer && <div className="flex gap-1.5 border-b border-line p-2.5">
            {TABS.map((t) => (
              <button key={t.key} type="button" onClick={() => { setTab(t.key); setActive(-1); input.current?.focus(); }}
                className={`chip ${tab === t.key ? "border-text bg-text text-bg" : "hover:text-text"}`}>
                {t.label}
                {t.key !== "all" && counts[t.key] > 0 && <span className="opacity-60">{counts[t.key]}</span>}
              </button>
            ))}
          </div>}
          <ul id={listId} role="listbox" className="max-h-[60vh] overflow-y-auto py-1">
            {shown.map((h, i) => (
              <li key={`${h.kind}-${h.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <a href={h.href} onClick={(e) => { e.preventDefault(); go(h.href); }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex items-center gap-3 px-3.5 py-2 ${i === active ? "bg-panel-2" : ""}`}>
                  <HitImage h={h} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-text">{h.name}</span>
                    <span className="block truncate text-xs text-muted">{h.sub}</span>
                  </span>
                  <span className="label flex-none text-[0.62rem]">{KIND_LABEL[h.kind]}</span>
                </a>
              </li>
            ))}
            {!shown.length && (
              <li className="px-4 py-5 text-sm text-muted">{loading ? "Searching…" : "No matches."}</li>
            )}
          </ul>
          {!pickPlayer && (
            <a href={`/search?q=${encodeURIComponent(q.trim())}`}
              onClick={(e) => { e.preventDefault(); go(`/search?q=${encodeURIComponent(q.trim())}`); }}
              className="block border-t border-line px-4 py-2.5 text-xs text-muted transition-colors hover:bg-panel-2 hover:text-accent">
              All results for “{q.trim()}”
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function HitImage({ h }: { h: Hit }) {
  if (h.kind === "country") {
    return h.flag
      ? <span className={`fi fi-${h.flag} fis flag-round`} style={{ width: 32, height: 32 }} aria-hidden />
      : <Blank text={initials(h.name)} round />;
  }
  if (!h.image) return <Blank text={initials(h.name)} round={h.kind === "player"} />;
  return (
    <img src={h.image} alt="" width={32} height={32} loading="lazy"
      className={`h-8 w-8 flex-none ${h.kind === "player" ? "rounded-full bg-panel-2 object-cover" : "object-contain"}`} />
  );
}

function Blank({ text, round }: { text: string; round: boolean }) {
  return (
    <span className={`inline-flex h-8 w-8 flex-none items-center justify-center bg-panel-2 font-mono text-[10px] text-muted ${round ? "rounded-full" : "rounded-md"}`}>
      {text}
    </span>
  );
}
