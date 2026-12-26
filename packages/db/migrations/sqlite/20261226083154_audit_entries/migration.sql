CREATE TABLE `louver_audit_entries` (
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
INSERT INTO `louver_audit_entries` (`id`, `created_at`, `actor_id`, `project_id`, `environment_id`, `subject`, `event`)
SELECT `id`, `created_at`, `actor_id`, `project_id`, `environment_id`, `subject`, `event`
FROM `louver_audit_log`;
--> statement-breakpoint
INSERT INTO `louver_audit_entries` (`id`, `created_at`, `actor_id`, `project_id`, `environment_id`, `subject`, `event`)
SELECT `id`, `created_at`, `actor_id`, `project_id`, `environment_id`,
	CASE substr(json_extract(`event`, '$._tag'), 1, instr(json_extract(`event`, '$._tag'), '.') - 1)
		WHEN 'flagConfig' THEN 'flag'
		WHEN 'segmentConfig' THEN 'segment'
		ELSE substr(json_extract(`event`, '$._tag'), 1, instr(json_extract(`event`, '$._tag'), '.') - 1)
	END,
	`event`
FROM `louver_audit_events`
WHERE NOT EXISTS (SELECT 1 FROM `louver_audit_entries` WHERE `louver_audit_entries`.`id` = `louver_audit_events`.`id`);
--> statement-breakpoint
DELETE FROM `louver_audit_log`
WHERE EXISTS (SELECT 1 FROM `louver_audit_entries` WHERE `louver_audit_entries`.`id` = `louver_audit_log`.`id`);
--> statement-breakpoint
DELETE FROM `louver_audit_events`
WHERE EXISTS (SELECT 1 FROM `louver_audit_entries` WHERE `louver_audit_entries`.`id` = `louver_audit_events`.`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_entries_project_idx` ON `louver_audit_entries` (`project_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_entries_project_actor_idx` ON `louver_audit_entries` (`project_id`,`actor_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_entries_project_subject_idx` ON `louver_audit_entries` (`project_id`,`subject`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_entries_environment_idx` ON `louver_audit_entries` (`environment_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_entries_actor_idx` ON `louver_audit_entries` (`actor_id`,`id`);
--> statement-breakpoint
CREATE INDEX `louver_audit_entries_subject_idx` ON `louver_audit_entries` (`subject`,`id`);