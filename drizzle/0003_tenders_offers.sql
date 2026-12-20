CREATE SCHEMA "bob";
--> statement-breakpoint
CREATE SCHEMA "kai";
--> statement-breakpoint
CREATE TABLE "bob"."offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"owner_id" text NOT NULL,
	"schema_version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tender_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"submitted_at" timestamp with time zone,
	CONSTRAINT "offers_tender_id_owner_id_unique" UNIQUE("tender_id","owner_id"),
	CONSTRAINT "offers_status" CHECK ("bob"."offers"."status" in ('draft', 'submitted')),
	CONSTRAINT "offers_schema_version" CHECK ("bob"."offers"."schema_version" > 0),
	CONSTRAINT "offers_submitted_at" CHECK (("bob"."offers"."status" = 'submitted') = ("bob"."offers"."submitted_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "kai"."tenders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"owner_id" text NOT NULL,
	"schema_version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "tenders_status" CHECK ("kai"."tenders"."status" in ('draft', 'published')),
	CONSTRAINT "tenders_schema_version" CHECK ("kai"."tenders"."schema_version" > 0),
	CONSTRAINT "tenders_published_at" CHECK (("kai"."tenders"."status" = 'published') = ("kai"."tenders"."published_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "bob"."offers" ADD CONSTRAINT "offers_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bob"."offers" ADD CONSTRAINT "offers_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "kai"."tenders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kai"."tenders" ADD CONSTRAINT "tenders_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offers_owner_id_index" ON "bob"."offers" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "tenders_status_published_at_index" ON "kai"."tenders" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "tenders_owner_id_index" ON "kai"."tenders" USING btree ("owner_id");--> statement-breakpoint
CREATE FUNCTION "public"."reject_closed_record_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'El registro % de %.% está cerrado (%) y no se puede modificar.', OLD.id, TG_TABLE_SCHEMA, TG_TABLE_NAME, OLD.status
		USING ERRCODE = 'integrity_constraint_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "tenders_published_immutable" BEFORE UPDATE OR DELETE ON "kai"."tenders" FOR EACH ROW WHEN (OLD.status = 'published') EXECUTE FUNCTION "public"."reject_closed_record_change"();--> statement-breakpoint
CREATE TRIGGER "offers_submitted_immutable" BEFORE UPDATE OR DELETE ON "bob"."offers" FOR EACH ROW WHEN (OLD.status = 'submitted') EXECUTE FUNCTION "public"."reject_closed_record_change"();
