CREATE TABLE "attachment_pages" (
	"attachment_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"text" text NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('spanish', text)) STORED NOT NULL,
	CONSTRAINT "attachment_pages_attachment_id_page_pk" PRIMARY KEY("attachment_id","page")
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "role" text DEFAULT 'buyer' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attachment_pages" ADD CONSTRAINT "attachment_pages_attachment_id_attachments_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachment_pages_search_index" ON "attachment_pages" USING gin ("search");--> statement-breakpoint
INSERT INTO "attachment_pages" ("attachment_id", "page", "text") SELECT "attachments"."id", "page"."number", "page"."text" FROM "attachments" CROSS JOIN LATERAL jsonb_array_elements_text("attachments"."pages") WITH ORDINALITY AS "page"("text", "number");--> statement-breakpoint
ALTER TABLE "attachments" DROP COLUMN "pages";--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_role_check" CHECK ("user"."role" in ('buyer', 'supplier'));