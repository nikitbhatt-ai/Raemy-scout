# Scout

A prospecting and enrichment pipeline. Scout discovers businesses via the Google
Places API, computes an after-hours "gap" priority, enriches each prospect with
public business-contact data extracted from its website by Claude Haiku, and
produces lists (CSV). **Scout produces lists only — it does not send outreach.**

## Stack

- **TypeScript + Next.js (App Router)**
- **Supabase (Postgres)** — the sole system of record
- **Vercel** for hosting (Vercel Cron for any future scheduled runs)
- **Google Places API (New / v1)** — Text Search + Place Details (official API only)
- **Anthropic SDK** called directly — **Haiku** for enrichment parsing

## How it works

```
POST /api/scout/run  { query, area, limit }
   │
   ├─ 1. Discovery   Places Text Search (paginated) → Place Details (phone/website/hours)
   │                 raw Details cached in places_cache (respects rate limits / re-billing)
   ├─ 2. Gap calc    pure function → weekend_status + gap_priority (high|med|low)
   ├─ 3. Dedupe      upsert on Google place_id → re-runs never duplicate
   └─ 4. Enrichment  fetch homepage + About/Contact → prospectEnricher (Haiku) →
                     { owner_name, email, instagram_handle, confidence }, stored on the row

GET /api/scout/export?area=…  → enriched list as CSV
```

Every model call goes through `runAgent()`, which logs tokens + dollar cost to
`usage_log` and enforces a hard per-run cost cap.

## Setup

1. **Install deps**

   ```bash
   npm install
   ```

2. **Configure env** — copy `.env.example` to `.env` and fill in:

   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
   - `GOOGLE_PLACES_API_KEY` (enable **Places API (New)** in Google Cloud)
   - `ANTHROPIC_API_KEY`
   - `SCOUT_RUN_COST_CAP_USD` (default `2.00`), `SCOUT_ENRICH_MODEL` (default `claude-haiku-4-5`)

3. **Apply the schema** to your Supabase project — `supabase/migrations/0001_scout_schema.sql`.
   Via the Supabase CLI:

   ```bash
   supabase db push          # or run the SQL in the Supabase SQL editor
   ```

## Run a pull for one area (locally)

```bash
npm run scout:pull -- --query "med spa" --area "Austin, TX" --limit 75
```

This runs discovery + enrichment and writes prospects to Supabase, printing a
summary (counts + total Anthropic cost for the run).

Then export the enriched list as CSV:

```bash
# via the running app
npm run dev
curl "http://localhost:3000/api/scout/export?area=Austin%2C%20TX" -o austin.csv
```

Or trigger a run over HTTP:

```bash
curl -X POST http://localhost:3000/api/scout/run \
  -H 'Content-Type: application/json' \
  -d '{"query":"med spa","area":"Austin, TX","limit":75}'
```

## Cost of a 75-clinic run

- **Anthropic (enrichment, Haiku):** ~1 Haiku call per clinic that has a website.
  Typical input is the homepage + About/Contact text capped at ~20k chars (~5k
  tokens); output is a small JSON object (~150 tokens). At Haiku pricing
  ($1 / 1M input, $5 / 1M output) that is roughly **$0.005–$0.007 per clinic**, so
  a full 75-clinic run lands around **$0.40–$0.55**. The `SCOUT_RUN_COST_CAP_USD`
  cap (default $2.00) makes a large city pull safe — enrichment stops cleanly if
  the cap is hit. Not every clinic has a website / reachable site, so real spend
  is usually lower.
- **Google Places (billed separately, not covered by the cost cap):** ~3 Text
  Search pages + up to 75 Place Details calls ≈ **$1–$1.50** at current Places
  (New) pricing. Cached Details avoid re-billing on re-runs.

So a first 75-clinic pull is on the order of **~$0.50 Anthropic + ~$1.50 Google**.

## Compliance & hygiene

- Uses the **official Google Places API only** — never scrapes Google Maps HTML.
- Place Details are cached (`places_cache`) to respect rate limits and avoid re-billing.
- Website fetching is rate-limited, sends a clear User-Agent, and **skips sites that
  block automated access** rather than working around them.
- Stores **business contact data only** (business phone/email, public owner name,
  public Instagram). No consumer/patient data.
- **No email guessing** — only emails literally present on the site are extracted.
- Per-run cost cap via `runAgent()` prevents unbounded spend.

## What is intentionally not built yet

- No outreach sending (that lives in the platform).
- No email pattern-permutation / guessing.
- No paid enrichment vendors (website + Haiku first).
- No UI beyond the run route and CSV export.

## Next steps: wiring Scout output into the platform's `clinics` table

1. **Map + import.** Add a mapping from `prospects` → `clinics` (e.g. `place_id`
   as the external key, `name`/`phone`/`website`/`owner_name`/`email`/`instagram_handle`
   → clinic fields) and an idempotent importer that upserts qualified prospects
   (e.g. `gap_priority in ('high','med')`) into `clinics` keyed on `place_id`.
2. **Promotion workflow.** Add a `status` transition / job that promotes a
   prospect to a clinic (and back-links the created clinic id on the prospect) so
   Scout stays a staging area and the platform owns the source of truth once a
   clinic is onboarded.
3. **Scheduled refresh.** Add a Vercel Cron job hitting `/api/scout/run` for a set
   of areas/verticals, plus a reconciliation step that refreshes stale
   `places_cache` rows and re-enriches clinics whose website/contact info changed.
