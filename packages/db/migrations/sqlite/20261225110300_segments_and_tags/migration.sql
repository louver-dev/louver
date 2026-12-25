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
ALTER TABLE `louver_flags` ADD `tags` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `louver_flags` ADD `maintainer_id` text;--> statement-breakpoint
CREATE INDEX `louver_segment_configs_environment_idx` ON `louver_segment_configs` (`environment_id`);--> statement-breakpoint
CREATE INDEX `louver_segment_revisions_environment_idx` ON `louver_segment_revisions` (`environment_id`);