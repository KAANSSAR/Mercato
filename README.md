<p align="center">
  <img src="web/src/app/icon.svg" width="72" alt="Mercato logo" />
</p>

<h1 align="center">Mercato</h1>

<p align="center"><b>What is a footballer actually worth?</b></p>

<p align="center">
  <a href="https://github.com/KAANSSAR/Mercato/actions/workflows/ci.yml"><img src="https://github.com/KAANSSAR/Mercato/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <img src="https://img.shields.io/badge/python-3.11%20%7C%203.12%20%7C%203.13-3776AB?logo=python&logoColor=white" alt="Python 3.11 | 3.12 | 3.13" />
  <a href="https://github.com/KAANSSAR/Mercato/actions/workflows/ci.yml"><img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/KAANSSAR/Mercato/badges/tests.json" alt="Tests" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-yellow" alt="MIT license" /></a>
</p>

<p align="center">
  Fair values for every player in Europe's top five leagues, worked out from how they play.<br />
  Live at <a href="https://mercato.kanishka-sarkar.com"><b>mercato.kanishka-sarkar.com</b></a>
</p>

---

Mercato gives every player in the Premier League, LaLiga, Serie A, Bundesliga and Ligue 1 a
value: a central figure, a likely range (P10 to P90) and the reasons behind it. Each value
sits next to Transfermarkt's, so you can see where the model and the market disagree.

It also has club, country and league pages, rankings, an undervalued list, a **Twin
Finder** (the nearest seasons or careers to any player's), a head-to-head **Compare**, and
a public track record that scores the model against what actually happened in the transfer
market.

## How a value is made

**1. Rating (0 to 100): how well he plays for his position.** Only on-pitch evidence,
over three seasons weighted towards the recent one:

- **Output:** goals and assists per 90, weighted by the opponent's strength and shrunk
  for small samples.
- **Impact:** his team's results above what was expected in the games he played.
- **Defence:** goals conceded below what was expected in the games he played.
- **Minutes:** his share of his club's minutes.
- **Opposition** and **team level:** how strong the opponents and teams he played with
  were.

Each one is compared with regulars in the same position, using fixed, published weights,
so a rating means the same thing on every page.

**2. Projection: where that rating is going.** Regressions fitted on every top-five
regular since 2016 project his rating over each season he has left, capturing age curves
and regression to the mean. Those seasons are discounted into a single index. No club,
league or buyer premium goes in: two players who play the same get the same value,
wherever they play.

**3. Euro scale: turning the order into money.** Mercato ranks every player within his
line (attack, midfield, defence, goalkeepers). The 20th-ranked defender gets the value of
the 20th most valuable regular defender on Transfermarkt. The order is entirely Mercato's.
**A player's own Transfermarkt value is never an input to his Mercato value.**

Every value ships with TreeSHAP drivers (performance, age, position), and players with
little evidence are flagged as low confidence rather than given a confident number.

## The track record

The model is re-run as of 1 July each year since 2019, using only what was known on that
date, then scored on the following year:

- **Rank agreement:** how closely Mercato's order matched Transfermarkt's at the time.
- **The trend test:** when Mercato rated a player above the market, did his market value
  rise over the next year? Players are split into five groups, from most under-rated to
  most over-rated, and compared with peers of the same line and age.
- **Fees:** for players sold that year, how far Mercato and Transfermarkt each were from
  the fee actually paid.

The headline finding is that the market has moved Mercato's way in every season tested.
Transfermarkt is still the better predictor of transfer fees, and the site says so: the
section is titled *"Mercato prices football, not fees."* Live numbers are on the
[home page](https://mercato.kanishka-sarkar.com).

## Architecture

```
transfermarkt-datasets ─┐
API-Football ───────────┤
Global Football Rankings┼─► GitHub Actions ─► Supabase Postgres ─► Next.js on Vercel
Mercato's own club Elo ─┘      (Python jobs)                         (server-side reads only)
```

- **Visitors only read the database.** Pages are rendered and cached on the server. No
  visitor ever triggers an API call or sees a key.
- **Scheduled jobs:**

| Job | When | What |
|---|---|---|
| `squads` | daily | Current squads from API-Football, so transfers show up between dataset releases |
| `gfr` | daily | League, club and FIFA ratings from Global Football Rankings |
| `model` | monthly | Refits the model, writes valuations, the track record and Twin Finder profiles |
| `media` | weekly | Club crests, flags, player photos and kit colours |
| `plan-check` | daily | Watches the API-Football plan and quota |
| `ci` | every push | Ruff and pytest |

Live match updates (`post-match`) are built but paused until the API-Football Pro plan
is switched on.

## Stack

- **Data and model:** Python 3.11+, pandas, NumPy, XGBoost, SciPy, psycopg, uv
- **Database:** Supabase Postgres, with migrations in `db/migrations`
- **Web:** Next.js 16 (App Router, Cache Components), React 19, Tailwind v4, TypeScript
- **Hosting:** Vercel, Cloudflare DNS, GitHub Actions

## Layout

| Path | What |
|---|---|
| `mercato/sources/` | One client per data source |
| `mercato/jobs/` | Scheduled jobs: squads, media, post-match, backfill |
| `mercato/features/` | Club Elo, opponent adjustment, GFR anchoring |
| `mercato/model/` | Rating, projection, valuation, explanations, track record |
| `mercato/scouting/` | Twin Finder: season and career profiles, nearest neighbours |
| `mercato/mapping/` | Matching players and clubs across sources |
| `db/` | Schema, migrations and manual overrides |
| `web/` | The Next.js site |
| `tests/` | pytest suite |

## Running it locally

```bash
uv sync --extra dev
cp .env.example .env              # fill in DATABASE_URL and API_FOOTBALL_KEY
uv run pytest
uv run python -m mercato.model.value --dry   # fit and check the model, write nothing
```

Run the site from `web/`, which needs `DATABASE_URL` set:

```bash
cd web
npm install
npm run dev
```

## Data and credits

- [transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets) (CC0): matches, appearances, fees and market values
- [API-Football](https://www.api-football.com): current squads
- [Global Football Rankings](https://globalfootballrankings.com): league, club and FIFA ratings

Code is MIT licensed. Mercato is an independent project by [Kanishka Sarkar](https://www.linkedin.com/in/kanishka-sarkar).
It is not affiliated with any club, league or Transfermarkt.
