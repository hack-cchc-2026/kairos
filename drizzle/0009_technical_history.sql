CREATE TABLE "kai"."technical_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tender_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"schema_version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"account_id" text NOT NULL,
	"run_id" uuid,
	"writer" text NOT NULL,
	"clause_id" text NOT NULL,
	"action" text NOT NULL,
	"previous" text NOT NULL,
	"proposal" text,
	CONSTRAINT "technical_history_tender_id_revision_unique" UNIQUE("tender_id","revision"),
	CONSTRAINT "technical_version" CHECK ("kai"."technical_history"."revision">0 and "kai"."technical_history"."schema_version">0),
	CONSTRAINT "technical_author" CHECK (("kai"."technical_history"."writer"='user' and "kai"."technical_history"."run_id" is null and "kai"."technical_history"."action" in ('edit','reject','accept')) or ("kai"."technical_history"."writer"='bases-writer' and "kai"."technical_history"."run_id" is not null and "kai"."technical_history"."action"='propose')),
	CONSTRAINT "technical_proposal" CHECK ("kai"."technical_history"."action"='edit' or "kai"."technical_history"."proposal" is not null)
);
--> statement-breakpoint
ALTER TABLE "kai"."tenders" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "kai"."technical_history" ADD CONSTRAINT "technical_history_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "kai"."tenders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kai"."technical_history" ADD CONSTRAINT "technical_history_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kai"."technical_history" ADD CONSTRAINT "technical_history_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "technical_history_account_id_index" ON "kai"."technical_history" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "technical_history_run_id_index" ON "kai"."technical_history" USING btree ("run_id");
--> statement-breakpoint
CREATE FUNCTION kai.advance_tender_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.revision := OLD.revision + 1;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER advance_tender_revision BEFORE UPDATE ON kai.tenders
FOR EACH ROW EXECUTE FUNCTION kai.advance_tender_revision();
--> statement-breakpoint
CREATE FUNCTION kai.protect_technical_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial de las Bases técnicas es inmutable.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER protect_technical_history BEFORE UPDATE OR DELETE ON kai.technical_history
FOR EACH ROW EXECUTE FUNCTION kai.protect_technical_history();
