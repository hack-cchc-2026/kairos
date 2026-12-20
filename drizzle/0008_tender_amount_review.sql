CREATE TABLE "kai"."tender_amount_confirmations" (
	"tender_id" uuid NOT NULL,
	"version" uuid NOT NULL,
	"confirmed_by" text NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tender_amount_confirmations_tender_id_version_pk" PRIMARY KEY("tender_id","version"),
	CONSTRAINT "confirmed_clp" CHECK ("kai"."tender_amount_confirmations"."amount" between 0 and 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE "kai"."tenders" ADD COLUMN "amount_version" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "kai"."tender_amount_confirmations" ADD CONSTRAINT "tender_amount_confirmations_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "kai"."tenders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kai"."tender_amount_confirmations" ADD CONSTRAINT "tender_amount_confirmations_confirmed_by_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tender_amount_confirmations_confirmed_by_index" ON "kai"."tender_amount_confirmations" USING btree ("confirmed_by");
--> statement-breakpoint
CREATE FUNCTION kai.check_tender_amount() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.data #> '{budget,available}' IS DISTINCT FROM NEW.data #> '{budget,available}' THEN
    NEW.amount_version := gen_random_uuid();
  ELSE
    NEW.amount_version := OLD.amount_version;
  END IF;
  IF NEW.status = 'published' AND NOT EXISTS (
    SELECT FROM kai.tender_amount_confirmations AS receipt
    WHERE receipt.tender_id = NEW.id AND receipt.version = NEW.amount_version
      AND receipt.confirmed_by = NEW.owner_id
      AND to_jsonb(receipt.amount) = NEW.data #> '{budget,available}'
  ) THEN
    RAISE EXCEPTION 'Confirma el monto de la nueva Licitación antes de publicar.'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER tender_amount_review BEFORE UPDATE ON kai.tenders
FOR EACH ROW WHEN (OLD.status = 'draft') EXECUTE FUNCTION kai.check_tender_amount();
