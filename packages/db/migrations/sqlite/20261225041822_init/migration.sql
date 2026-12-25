CREATE TABLE `louver_audit_events` (
	`id` text PRIMARY KEY,
	`created_at` integer NOT NULL,
	`actor_id` text,
	`project_id` text,
	`environment_id` text,
	`event` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `louver_flag_configs` (
	`flag_id` text NOT NULL,
	`environment_id` text NOT NULL,
	`revision` integer NOT NULL,
	CONSTRAINT `louver_flag_configs_pk` PRIMARY KEY(`flag_id`, `environment_id`),
	CONSTRAINT `louver_flag_configs_revision_fk` FOREIGN KEY (`flag_id`,`environment_id`,`revision`) REFERENCES `louver_flag_revisions`(`flag_id`,`environment_id`,`revision`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_flag_revisions` (
	`flag_id` text NOT NULL,
	`environment_id` text NOT NULL,
	`revision` integer NOT NULL,
	`config` text NOT NULL,
	`actor_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `louver_flag_revisions_pk` PRIMARY KEY(`flag_id`, `environment_id`, `revision`),
	CONSTRAINT `fk_louver_flag_revisions_flag_id_louver_flags_id_fk` FOREIGN KEY (`flag_id`) REFERENCES `louver_flags`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_louver_flag_revisions_environment_id_louver_environments_id_fk` FOREIGN KEY (`environment_id`) REFERENCES `louver_environments`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_flags` (
	`id` text PRIMARY KEY,
	`project_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`tags` text NOT NULL,
	`maintainer_id` text,
	`client_side` integer NOT NULL,
	`salt` text NOT NULL,
	`variants` text NOT NULL,
	`default_variants` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_louver_flags_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `louver_flags_project_id_key_unique` UNIQUE(`project_id`,`key`)
);
--> statement-breakpoint
CREATE TABLE `louver_environments` (
	`id` text PRIMARY KEY,
	`project_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`admins_only` integer DEFAULT false NOT NULL,
	`version` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_louver_environments_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `louver_environments_project_id_key_unique` UNIQUE(`project_id`,`key`)
);
--> statement-breakpoint
CREATE TABLE `louver_members` (
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	CONSTRAINT `louver_members_pk` PRIMARY KEY(`project_id`, `user_id`),
	CONSTRAINT `fk_louver_members_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_projects` (
	`id` text PRIMARY KEY,
	`key` text NOT NULL UNIQUE,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `louver_sdk_keys` (
	`id` text PRIMARY KEY,
	`environment_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`secret_hash` text NOT NULL UNIQUE,
	`last_characters` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_louver_sdk_keys_environment_id_louver_environments_id_fk` FOREIGN KEY (`environment_id`) REFERENCES `louver_environments`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_segment_configs` (
	`segment_id` text NOT NULL,
	`environment_id` text NOT NULL,
	`revision` integer NOT NULL,
	CONSTRAINT `louver_segment_configs_pk` PRIMARY KEY(`segment_id`, `environment_id`),
	CONSTRAINT `louver_segment_configs_revision_fk` FOREIGN KEY (`segment_id`,`environment_id`,`revision`) REFERENCES `louver_segment_revisions`(`segment_id`,`environment_id`,`revision`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_segment_revisions` (
	`segment_id` text NOT NULL,
	`environment_id` text NOT NULL,
	`revision` integer NOT NULL,
	`config` text NOT NULL,
	`actor_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `louver_segment_revisions_pk` PRIMARY KEY(`segment_id`, `environment_id`, `revision`),
	CONSTRAINT `fk_louver_segment_revisions_segment_id_louver_segments_id_fk` FOREIGN KEY (`segment_id`) REFERENCES `louver_segments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_louver_segment_revisions_environment_id_louver_environments_id_fk` FOREIGN KEY (`environment_id`) REFERENCES `louver_environments`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_segments` (
	`id` text PRIMARY KEY,
	`project_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_louver_segments_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `louver_segments_project_id_key_unique` UNIQUE(`project_id`,`key`)
);
--> statement-breakpoint
CREATE INDEX `louver_audit_events_project_idx` ON `louver_audit_events` (`project_id`,`id`);--> statement-breakpoint
CREATE INDEX `louver_flag_configs_environment_idx` ON `louver_flag_configs` (`environment_id`);--> statement-breakpoint
CREATE INDEX `louver_flag_revisions_environment_idx` ON `louver_flag_revisions` (`environment_id`);--> statement-breakpoint
CREATE INDEX `louver_members_user_idx` ON `louver_members` (`user_id`);--> statement-breakpoint
CREATE INDEX `louver_sdk_keys_environment_idx` ON `louver_sdk_keys` (`environment_id`);--> statement-breakpoint
CREATE INDEX `louver_segment_configs_environment_idx` ON `louver_segment_configs` (`environment_id`);--> statement-breakpoint
CREATE INDEX `louver_segment_revisions_environment_idx` ON `louver_segment_revisions` (`environment_id`);