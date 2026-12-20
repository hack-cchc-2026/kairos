CREATE TABLE "bob"."company_profiles" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"schema_version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_profiles_schema_version" CHECK ("bob"."company_profiles"."schema_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "bob"."company_profiles" ADD CONSTRAINT "company_profiles_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;