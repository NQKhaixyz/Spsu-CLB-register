ALTER TABLE `auth_sessions` ADD `last_seen_at` integer;--> statement-breakpoint
CREATE INDEX `auth_sessions_last_seen` ON `auth_sessions` (`last_seen_at`);