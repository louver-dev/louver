CREATE TABLE `louver_two_factors` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL UNIQUE,
	`secret` text NOT NULL,
	`backup_codes` text NOT NULL,
	`verified` integer NOT NULL,
	`failed_verification_count` integer NOT NULL,
	`locked_until` integer,
	CONSTRAINT `fk_louver_two_factors_user_id_louver_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `louver_users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `louver_users` ADD `two_factor_enabled` integer DEFAULT false NOT NULL;