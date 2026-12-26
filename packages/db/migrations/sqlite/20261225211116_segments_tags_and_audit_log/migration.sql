CREATE TABLE `louver_audit_log` (
	`id` text PRIMARY KEY,
	`created_at` integer NOT NULL,
	`actor_id` text,
	`actor_name` text,
	`project_id` text,
	`environment_id` text,
	`subject` text NOT NULL,
	`event` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `louver_audit_log` (`id`, `created_at`, `actor_id`, `project_id`, `environment_id`, `subject`, `event`)
SELECT `id`, `created_at`, `actor_id`, `project_id`, `environment_id`,
	CASE substr(json_extract(`event`, '$._tag'), 1, instr(json_extract(`event`, '$._tag'), '.') - 1)
		WHEN 'flagConfig' THEN 'flag'
		WHEN 'segmentConfig' THEN 'segment'
		ELSE substr(json_extract(`event`, '$._tag'), 1, instr(json_extract(`event`, '$._tag'), '.') - 1)
	END,
	`event`
FROM `louver_audit_events`;
--> statement-breakpoint
DELETE FROM `louver_audit_events`
WHERE EXISTS (SELECT 1 FROM `louver_audit_log` WHERE `louver_audit_log`.`id` = `louver_audit_events`.`id`);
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
ALTER TABLE `louver_flags` ADD `tags` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `louver_flags` ADD `maintainer_id` text;
--> statement-breakpoint
CREATE INDEX `louver_audit_log_project_idx` ON `louver_audit_log` (`project_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_log_project_actor_idx` ON `louver_audit_log` (`project_id`,`actor_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_log_project_subject_idx` ON `louver_audit_log` (`project_id`,`subject`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_log_environment_idx` ON `louver_audit_log` (`environment_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_log_actor_idx` ON `louver_audit_log` (`actor_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_log_subject_idx` ON `louver_audit_log` (`subject`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_segment_configs_environment_idx` ON `louver_segment_configs` (`environment_id`);
--> statement-breakpoint
CREATE INDEX `louver_segment_revisions_environment_idx` ON `louver_segment_revisions` (`environment_id`);