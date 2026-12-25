CREATE TABLE "louver_members" (
	"project_id" text,
	"user_id" text,
	"role" text NOT NULL,
	CONSTRAINT "louver_members_pkey" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "louver_environments" ADD COLUMN "admins_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "louver_members_user_idx" ON "louver_members" ("user_id");--> statement-breakpoint
ALTER TABLE "louver_members" ADD CONSTRAINT "louver_members_project_id_louver_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "louver_projects"("id") ON DELETE CASCADE;