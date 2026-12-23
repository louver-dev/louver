CREATE TABLE `louver_access_tokens` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`secret_hash` text NOT NULL UNIQUE,
	`last_characters` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_louver_access_tokens_user_id_louver_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `louver_users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `louver_access_tokens_user_idx` ON `louver_access_tokens` (`user_id`);