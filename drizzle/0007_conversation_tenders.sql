ALTER TABLE "kai"."tenders" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "kai"."tenders" ADD COLUMN "need" jsonb;--> statement-breakpoint
ALTER TABLE "kai"."tenders" ADD CONSTRAINT "tenders_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kai"."tenders" ADD CONSTRAINT "tenders_conversation_id_unique" UNIQUE("conversation_id");