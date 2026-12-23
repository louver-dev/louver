CREATE TABLE "louver_audit_events" (
	"id" text PRIMARY KEY,
	"created_at" timestamp with time zone NOT NULL,
	"actor_id" text,
	"project_id" text,
	"environment_id" text,
	"event" json NOT NULL
);
--> statement-breakpoint
CREATE TABLE "louver_environments" (
	"id" text PRIMARY KEY,
	"project_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "louver_environments_project_id_key_unique" UNIQUE("project_id","key")
);
--> statement-breakpoint
CREATE TABLE "louver_flag_configs" (
	"flag_id" text,
	"environment_id" text,
	"revision" integer NOT NULL,
	CONSTRAINT "louver_flag_configs_pkey" PRIMARY KEY("flag_id","environment_id")
);
--> statement-breakpoint
CREATE TABLE "louver_flag_revisions" (
	"flag_id" text,
	"environment_id" text,
	"revision" integer,
	"config" json NOT NULL,
	"actor_id" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "louver_flag_revisions_pkey" PRIMARY KEY("flag_id","environment_id","revision")
);
--> statement-breakpoint
CREATE TABLE "louver_flags" (
	"id" text PRIMARY KEY,
	"project_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"client_side" boolean NOT NULL,
	"salt" text NOT NULL,
	"variants" json NOT NULL,
	"default_variants" json NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "louver_flags_project_id_key_unique" UNIQUE("project_id","key")
);
--> statement-breakpoint
CREATE TABLE "louver_projects" (
	"id" text PRIMARY KEY,
	"key" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "louver_flag_configs_environment_idx" ON "louver_flag_configs" ("environment_id");--> statement-breakpoint
CREATE INDEX "louver_flag_revisions_environment_idx" ON "louver_flag_revisions" ("environment_id");--> statement-breakpoint
ALTER TABLE "louver_environments" ADD CONSTRAINT "louver_environments_project_id_louver_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "louver_projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_flag_configs" ADD CONSTRAINT "louver_flag_configs_revision_fk" FOREIGN KEY ("flag_id","environment_id","revision") REFERENCES "louver_flag_revisions"("flag_id","environment_id","revision") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_flag_revisions" ADD CONSTRAINT "louver_flag_revisions_flag_id_louver_flags_id_fkey" FOREIGN KEY ("flag_id") REFERENCES "louver_flags"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_flag_revisions" ADD CONSTRAINT "louver_flag_revisions_PyEaMcztpPc8_fkey" FOREIGN KEY ("environment_id") REFERENCES "louver_environments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_flags" ADD CONSTRAINT "louver_flags_project_id_louver_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "louver_projects"("id") ON DELETE CASCADE;