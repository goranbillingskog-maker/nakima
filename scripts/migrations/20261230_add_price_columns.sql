-- Nakima structured clinic prices migration (2026-12-30)
-- Run this once in Nakima Supabase -> SQL Editor (project: tfhyvrbaktxdpmqujlft)

ALTER TABLE public.clinics
  ADD COLUMN IF NOT EXISTS prices jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS price_source_url text,
  ADD COLUMN IF NOT EXISTS price_verified_at date;

-- Ensure prices is always a JSON array
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clinics_prices_is_array'
      AND conrelid = 'public.clinics'::regclass
  ) THEN
    ALTER TABLE public.clinics
      ADD CONSTRAINT clinics_prices_is_array
      CHECK (jsonb_typeof(prices) = 'array');
  END IF;
END $$;

-- Partial index for price freshness audits & periodic re-verification
CREATE INDEX IF NOT EXISTS idx_clinics_price_verified_at
  ON public.clinics (price_verified_at)
  WHERE price_verified_at IS NOT NULL;

-- Backfill price_source_url & price_verified_at for already-verified non-Bokadirekt prices
UPDATE public.clinics
SET
  price_source_url = source_urls[1],
  price_verified_at = COALESCE(last_verified_at, CURRENT_DATE)
WHERE price_first_visit_sek IS NOT NULL
  AND price_source_url IS NULL
  AND cardinality(source_urls) > 0
  AND source_urls[1] NOT ILIKE '%bokadirekt%';
