CREATE TABLE `louver_mails` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`link_id` text,
	`language` text NOT NULL,
	`created_at` integer NOT NULL,
	`attempts` integer NOT NULL,
	`due_at` integer,
	`tried_with` text,
	CONSTRAINT `fk_louver_mails_user_id_louver_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `louver_users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_louver_mails_link_id_louver_verifications_id_fk` FOREIGN KEY (`link_id`) REFERENCES `louver_verifications`(`id`) ON DELETE CASCADE
);
