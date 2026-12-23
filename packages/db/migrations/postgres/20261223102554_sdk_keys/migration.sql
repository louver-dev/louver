CREATE TABLE "louver_sdk_keys" (
	"id" text PRIMARY KEY,
	"environment_id" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"secret_hash" text NOT NULL UNIQUE,
	"last_characters" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "louver_sdk_keys_environment_idx" ON "louver_sdk_keys" ("environment_id");--> statement-breakpoint
ALTER TABLE "louver_sdk_keys" ADD CONSTRAINT "louver_sdk_keys_environment_id_louver_environments_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "louver_environments"("id") ON DELETE CASCADE;