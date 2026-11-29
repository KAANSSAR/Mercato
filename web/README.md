# web

The Mercato site: Next.js 16 (App Router, Cache Components) on Vercel, at
mercato.kanishka-sarkar.com. It reads Supabase Postgres on the server only; visitors never
get a database key, and pages are cached for an hour (the status banner for a minute).

## Run it

```
cd web
npm install
echo 'DATABASE_URL=<Supabase transaction pooler URI, port 6543>' > .env.local
npm run dev        # http://localhost:3000
npm run build      # what Vercel runs; builds with no database too (empty pages)
```

## Pages

| Route | What |
|---|---|
| `/` | Most valuable, undervalued by the market, how it works |
| `/players/[id]` | Value and range against Transfermarkt, rating radar, six-season projection, value over time; club colour over country colour |
| `/clubs/[id]` | Squad by line with values, squad value against Transfermarkt, GFR rating; club colours |
| `/nations/[id]` | A country as a team: its players in the top five leagues by line, FIFA ranking; country colours |
| `/rankings` | Most valuable, undervalued, overvalued, by line |
| `/search?q=` | Players, clubs and countries, accents ignored (migration 013) |
| `/api/search?q=` | JSON for the search box suggestions, each labelled Player, Club or Country |

## Design

From the pitch deck: near-black green base, warm off-white text, lime accent; Oswald,
Inter and JetBrains Mono, self-hosted. The colour layer (`src/lib/colour.ts`): club and
country colours as a 24% tint; white or black primaries hand over to the secondary; lines
and labels in a club colour are lifted until they read on the dark base. Credits in the
footer: images from API-Football, ratings from Global Football Rankings.

## Live status contract

The backend keeps one row in `service_status`. Every page reads it (cached with the page) and adapts. Nothing on the site should ever error because live data is missing.

| Column | Use |
|---|---|
| `live_enabled` | Master switch for live features |
| `reason` | Banner text when live is off |
| `last_live_update` | "Updated 2h ago" and "Stats as of 22 Nov" |
| `seasons` | Which seasons have full stats, for season pickers |
| `plan` | Not shown publicly. Free plan still runs live updates |

### When `live_enabled` is true
Everything shows as normal. Show "Updated Xh ago" from `last_live_update`. If that's more than 48 hours old on a matchday, show a soft "Updates delayed" note.

### When `live_enabled` is false
- **Banner** at the top of every page: `reason`, plus "Stats as of <last_live_update date>". Neutral tone, not an error style.
- **Hide:** "updated after every game" badges, latest results strip, live form strip, "this week's matches", standings "as of today" wording.
- **Keep, from last good data:** player and club profiles, valuations and ranges, SHAP drivers, the under/overvalued ranking, compare, twin finder, historical match logs.
- **Relabel:** standings and form show "as of <date>" instead of "current".
- Season pickers only offer seasons in `seasons` plus any already stored.

### Rules
- Gate live components with one shared hook or component, e.g. `<LiveOnly>`, never ad hoc checks.
- If `service_status` can't be read, treat it as live off. Fail closed, never show a broken widget.
