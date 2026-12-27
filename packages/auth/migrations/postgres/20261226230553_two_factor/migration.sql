CREATE TABLE "louver_two_factors" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL UNIQUE,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"verified" boolean NOT NULL,
	"failed_verification_count" integer NOT NULL,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "louver_users" ADD COLUMN "two_factor_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "louver_two_factors" ADD CONSTRAINT "louver_two_factors_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;