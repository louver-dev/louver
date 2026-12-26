ALTER TABLE "louver_environments" ADD COLUMN "version_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "louver_projects" ADD COLUMN "version_id" text DEFAULT '' NOT NULL;