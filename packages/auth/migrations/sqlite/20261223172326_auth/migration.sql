CREATE TABLE `louver_accounts` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`account_id` text NOT NULL,
	`password` text,
	`access_token` text,
	`access_token_expires_at` integer,
	`refresh_token` text,
	`refresh_token_expires_at` integer,
	`id_token` text,
	`scope` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_louver_accounts_user_id_louver_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `louver_users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_rate_limits` (
	`id` text PRIMARY KEY,
	`key` text NOT NULL UNIQUE,
	`count` integer NOT NULL,
	`last_request` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `louver_sessions` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`token` text NOT NULL UNIQUE,
	`expires_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_louver_sessions_user_id_louver_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `louver_users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `louver_users` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text NOT NULL UNIQUE,
	`email_verified` integer NOT NULL,
	`image` text,
	`owner` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `louver_verifications` (
	`id` text PRIMARY KEY,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `louver_accounts_user_idx` ON `louver_accounts` (`user_id`);--> statement-breakpoint
CREATE INDEX `louver_sessions_user_idx` ON `louver_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `louver_verifications_identifier_idx` ON `louver_verifications` (`identifier`);--> statement-breakpoint
CREATE INDEX `louver_verifications_value_idx` ON `louver_verifications` (`value`);