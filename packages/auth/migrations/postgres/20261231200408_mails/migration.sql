CREATE TABLE "louver_mails" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"link_id" text,
	"language" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"attempts" integer NOT NULL,
	"due_at" timestamp with time zone,
	"tried_with" text
);
--> statement-breakpoint
ALTER TABLE "louver_mails" ADD CONSTRAINT "louver_mails_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_mails" ADD CONSTRAINT "louver_mails_link_id_louver_verifications_id_fkey" FOREIGN KEY ("link_id") REFERENCES "louver_verifications"("id") ON DELETE CASCADE;