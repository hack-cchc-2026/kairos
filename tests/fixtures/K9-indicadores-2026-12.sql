-- K9 / December 2026. Standalone PostgreSQL demo fixture, outside product migrations.
-- Use a Chilean calendar date (America/Santiago) for the relevant transaction.
BEGIN;
SET LOCAL search_path = public;
CREATE SCHEMA IF NOT EXISTS kai;

CREATE TABLE IF NOT EXISTS kai.indicator_rates (
  unit text NOT NULL CHECK (unit IN ('UF','UTM','UTA')),
  effective_on date NOT NULL,
  clp_per_unit numeric(16,2) NOT NULL CHECK (clp_per_unit > 0 AND clp_per_unit < 'Infinity'::numeric),
  source_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT current_timestamp,
  PRIMARY KEY (unit,effective_on),
  CHECK (unit = 'UF' OR extract(day FROM effective_on) = 1)
);

INSERT INTO kai.indicator_rates (unit, effective_on, clp_per_unit, source_url) VALUES
  ('UTM', DATE '2026-12-01', 72802.00, 'https://www.sii.cl/valores_y_fechas/utm/utm2026.htm'),
  ('UTA', DATE '2026-12-01', 873624.00, 'https://www.sii.cl/valores_y_fechas/utm/utm2026.htm'),
  ('UF', DATE '2026-12-01', 41446.78, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-02', 41453.67, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-03', 41460.56, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-04', 41467.45, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-05', 41474.35, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-06', 41481.24, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-07', 41488.14, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-08', 41495.04, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-09', 41501.94, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-10', 41509.95, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-11', 41517.96, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-12', 41525.97, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-13', 41533.99, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-14', 41542.00, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-15', 41550.02, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-16', 41558.04, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-17', 41566.06, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-18', 41574.08, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-19', 41582.10, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-20', 41590.13, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-21', 41598.15, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-22', 41606.18, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-23', 41614.21, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-24', 41622.24, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-25', 41630.28, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-26', 41638.31, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-27', 41646.35, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-28', 41654.38, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-29', 41662.42, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-30', 41670.46, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm'),
  ('UF', DATE '2026-12-31', 41678.50, 'https://www.sii.cl/valores_y_fechas/uf/uf2026.htm')
ON CONFLICT (unit,effective_on) DO NOTHING;

-- Expose one rate per unit and valid date, including the peso as the base.
CREATE OR REPLACE VIEW kai.daily_rates AS
WITH rates AS (
SELECT effective_on + n AS local_date, unit, clp_per_unit, source_url
FROM kai.indicator_rates
CROSS JOIN LATERAL generate_series(0,
  CASE WHEN unit = 'UF' THEN 0
       ELSE (effective_on + interval '1 month')::date - effective_on - 1 END
) AS days(n)
)
SELECT * FROM rates
UNION ALL
SELECT DISTINCT local_date, 'CLP', 1::numeric, NULL::text FROM rates;

-- Unavailable dates and unknown units yield NULL, never a nearby rate.
CREATE OR REPLACE FUNCTION kai.convert_amount(amount numeric, origin text, destination text, local_day date)
RETURNS numeric LANGUAGE sql STABLE STRICT AS $$
  SELECT amount * a.clp_per_unit / b.clp_per_unit
  FROM kai.daily_rates a JOIN kai.daily_rates b USING (local_date)
  WHERE a.local_date = local_day AND a.unit = origin AND b.unit = destination
$$;

COMMIT;

-- SELECT kai.convert_amount(1, 'UF', 'CLP', DATE '2026-12-19');
-- SELECT kai.convert_amount(5000, 'UTM', 'CLP', DATE '2026-12-19');
-- SELECT * FROM kai.daily_rates WHERE local_date = DATE '2026-12-19';
