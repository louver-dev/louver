CREATE TABLE `louver_entered_attributes` (
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`attribute` text NOT NULL,
	`type` text NOT NULL,
	`value` text NOT NULL,
	CONSTRAINT `louver_entered_attributes_pk` PRIMARY KEY(`project_id`, `kind`, `attribute`, `type`, `value`),
	CONSTRAINT `fk_louver_entered_attributes_project_id_louver_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `louver_projects`(`id`) ON DELETE CASCADE
);
