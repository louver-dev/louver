CREATE TABLE `louver_attributes` (
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`attribute` text NOT NULL,
	`type` text NOT NULL,
	`value` text NOT NULL,
	`last_sent_at` integer NOT NULL,
	CONSTRAINT `louver_attributes_pk` PRIMARY KEY(`project_id`, `kind`, `attribute`, `type`, `value`),
	CONSTRAINT `fk_louver_attributes_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `louver_attributes_last_sent_at_idx` ON `louver_attributes` (`last_sent_at`);