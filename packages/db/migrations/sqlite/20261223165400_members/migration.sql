CREATE TABLE `louver_members` (
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	CONSTRAINT `louver_members_pk` PRIMARY KEY(`project_id`, `user_id`),
	CONSTRAINT `fk_louver_members_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `louver_environments` ADD `admins_only` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `louver_members_user_idx` ON `louver_members` (`user_id`);