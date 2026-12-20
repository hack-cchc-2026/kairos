CREATE TABLE "bob"."offer_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"offer_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"schema_version" integer NOT NULL,
	"status" text NOT NULL,
	"data" jsonb NOT NULL,
	"account_id" text NOT NULL,
	"writer" text,
	"part" text,
	"run_id" uuid,
	CONSTRAINT "offer_history_offer_id_revision_unique" UNIQUE("offer_id","revision"),
	CONSTRAINT "history_version" CHECK ("bob"."offer_history"."revision">0 and "bob"."offer_history"."schema_version">0),
	CONSTRAINT "history_status" CHECK ("bob"."offer_history"."status" in ('draft','submitted')),
	CONSTRAINT "history_author" CHECK (("bob"."offer_history"."writer" is null and "bob"."offer_history"."part" is null and "bob"."offer_history"."revision"=1 and "bob"."offer_history"."run_id" is null) or
 ("bob"."offer_history"."writer" is not null and "bob"."offer_history"."part" is not null and "bob"."offer_history"."writer" in ('user','legal-analyst','financial-analyst','technical-analyst','buyer-advocate','bidder-advocate')
 and "bob"."offer_history"."part" in ('legalViability','economicViability','technicalViability','annexes','technical','apu','economic','doubts','buyerReview','bidderReview','submit')
 and ("bob"."offer_history"."status"='submitted')=("bob"."offer_history"."part"='submit') and ("bob"."offer_history"."part"<>'submit' or "bob"."offer_history"."writer"='user')))
);
--> statement-breakpoint
ALTER TABLE "bob"."offers" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "bob"."offers" ADD COLUMN "content_revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "bob"."offer_history" ADD CONSTRAINT "offer_history_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "bob"."offers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bob"."offer_history" ADD CONSTRAINT "offer_history_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bob"."offer_history" ADD CONSTRAINT "offer_history_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offer_history_account_id_index" ON "bob"."offer_history" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "offer_history_run_id_index" ON "bob"."offer_history" USING btree ("run_id");--> statement-breakpoint
ALTER TABLE "bob"."offers" ADD CONSTRAINT "offer_revision" CHECK ("bob"."offers"."content_revision" between 0 and "bob"."offers"."revision");
--> statement-breakpoint
-- Existing submitted rows are frozen. Adding columns with defaults avoids an UPDATE.
ALTER TABLE bob.offers ALTER COLUMN revision SET DEFAULT 0, ALTER COLUMN content_revision SET DEFAULT 0;
--> statement-breakpoint
INSERT INTO bob.offer_history (offer_id, revision, schema_version, status, data, account_id, created_at)
SELECT id, revision, schema_version, status, data, owner_id, updated_at FROM bob.offers;
--> statement-breakpoint
CREATE FUNCTION bob.protect_offer_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial de la Oferta es inmutable.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER protect_offer_history BEFORE UPDATE OR DELETE ON bob.offer_history
FOR EACH ROW EXECUTE FUNCTION bob.protect_offer_history();
