CREATE TABLE "louver_access_tokens" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"secret_hash" text NOT NULL UNIQUE,
	"last_characters" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "louver_access_tokens_user_idx" ON "louver_access_tokens" ("user_id");--> statement-breakpoint
ALTER TABLE "louver_access_tokens" ADD CONSTRAINT "louver_access_tokens_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;