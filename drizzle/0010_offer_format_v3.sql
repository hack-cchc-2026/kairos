-- Custom SQL migration file, put your code below! --
-- Offer format 3 (ADR 0033 and 0046): each area of the Viabilidad becomes its own
-- part and the stored recommendation is dropped, since code computes it. Each APU
-- splits into its structure (apu), with an id per Insumo in its stored order,
-- and its prices (economic), each price kept with the kind and unit it was set
-- for. A submitted Oferta cannot change, so the migration stops and asks for a
-- decision instead.
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "bob"."offers" WHERE "schema_version" = 2 AND "status" = 'submitted') THEN
		RAISE EXCEPTION 'Hay Ofertas enviadas en el formato 2: su transición necesita una decisión.';
	END IF;
END $$;--> statement-breakpoint
UPDATE "bob"."offers" AS "offer"
SET
	"schema_version" = 3,
	"data" = ("offer"."data" - 'viability' - 'economic')
		|| CASE WHEN "offer"."data" #> '{viability,economic}' IS NULL THEN '{}'::jsonb
			ELSE jsonb_build_object('economicViability', "offer"."data" #> '{viability,economic}') END
		|| CASE WHEN "offer"."data" #> '{viability,technical}' IS NULL THEN '{}'::jsonb
			ELSE jsonb_build_object('technicalViability', "offer"."data" #> '{viability,technical}') END
		|| CASE WHEN "offer"."data" #> '{viability,legal}' IS NULL THEN '{}'::jsonb
			ELSE jsonb_build_object('legalViability', "offer"."data" #> '{viability,legal}') END
		|| COALESCE((
			SELECT jsonb_build_object('apu', jsonb_object_agg("item"."key", jsonb_build_object('supplies', (
				SELECT jsonb_agg(jsonb_build_object(
					'id', 's' || "supply"."position",
					'kind', "supply"."value" -> 'kind',
					'description', "supply"."value" -> 'description',
					'unit', "supply"."value" -> 'unit',
					'yield', "supply"."value" -> 'yield'
				) ORDER BY "supply"."position")
				FROM jsonb_array_elements("item"."value" #> '{apu,supplies}') WITH ORDINALITY AS "supply"("value", "position")
			))))
			FROM jsonb_each("offer"."data" -> 'economic') AS "item"
			WHERE "item"."value" ? 'apu'
			HAVING count(*) > 0
		), '{}'::jsonb)
		|| COALESCE((
			SELECT jsonb_build_object('economic', jsonb_object_agg("item"."key",
				("item"."value" - 'apu') || CASE WHEN "item"."value" ? 'apu' THEN jsonb_build_object(
					'prices', (
						SELECT jsonb_object_agg('s' || "supply"."position",
							CASE WHEN "supply"."value" -> 'price' ? 'pending' THEN "supply"."value" -> 'price'
							ELSE jsonb_build_object('kind', "supply"."value" -> 'kind', 'unit', "supply"."value" -> 'unit')
								|| ("supply"."value" -> 'price') END)
						FROM jsonb_array_elements("item"."value" #> '{apu,supplies}') WITH ORDINALITY AS "supply"("value", "position")
					),
					'overheadPct', "item"."value" #> '{apu,overheadPct}',
					'profitPct', "item"."value" #> '{apu,profitPct}'
				) ELSE '{}'::jsonb END))
			FROM jsonb_each("offer"."data" -> 'economic') AS "item"
			HAVING count(*) > 0
		), '{}'::jsonb)
WHERE "offer"."schema_version" = 2;
