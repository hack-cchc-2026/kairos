CREATE TABLE "bob"."published_documents" (
	"attachment_id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "published_document_title" CHECK (btrim("bob"."published_documents"."title") <> '' and char_length("bob"."published_documents"."title") <= 180)
);
--> statement-breakpoint
CREATE TABLE "bob"."working_copy_revisions" (
	"attachment_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"document" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "working_copy_revisions_attachment_id_revision_pk" PRIMARY KEY("attachment_id","revision"),
	CONSTRAINT "working_copy_revision" CHECK ("bob"."working_copy_revisions"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "bob"."published_documents" ADD CONSTRAINT "published_documents_attachment_id_attachments_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bob"."working_copy_revisions" ADD CONSTRAINT "working_copy_revisions_document_fk" FOREIGN KEY ("attachment_id") REFERENCES "bob"."published_documents"("attachment_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE FUNCTION bob.protect_working_copy_revisions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Las versiones guardadas de una copia de trabajo no se modifican.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER protect_working_copy_revisions BEFORE UPDATE OR DELETE ON bob.working_copy_revisions
FOR EACH ROW EXECUTE FUNCTION bob.protect_working_copy_revisions();
