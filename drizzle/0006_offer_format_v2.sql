-- Custom SQL migration file, put your code below! --
-- Offer format 2 (ADR 0021): each Viabilidad check carries its status and both quotes.
-- A draft in format 1 loses its Viabilidad, which Bob computes again. A submitted
-- Oferta cannot change, so the migration stops and asks for a decision instead.
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "bob"."offers" WHERE "schema_version" = 1 AND "status" = 'submitted') THEN
		RAISE EXCEPTION 'Hay Ofertas enviadas en el formato 1: su transición necesita una decisión.';
	END IF;
END $$;--> statement-breakpoint
UPDATE "bob"."offers" SET "schema_version" = 2, "data" = "data" - 'viability' WHERE "schema_version" = 1;
