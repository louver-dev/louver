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
CREATE INDEX `louver_sdk_keys_environment_idx` ON `louver_sdk_keys` (`environment_id`);