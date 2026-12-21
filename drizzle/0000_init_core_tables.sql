CREATE TABLE `backup_record` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`file_name` text NOT NULL,
	`file_path` text NOT NULL,
	`file_size` integer DEFAULT 0 NOT NULL,
	`backup_type` text NOT NULL,
	`status` text NOT NULL,
	`secondary_status` text,
	`error_msg` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_backup_created` ON `backup_record` (`created_at`);--> statement-breakpoint
CREATE TABLE `operation_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`staff_id` integer,
	`authorizer_id` integer,
	`action` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text,
	`before_json` text,
	`after_json` text,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`authorizer_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_oplog_created` ON `operation_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_oplog_staff` ON `operation_log` (`staff_id`);--> statement-breakpoint
CREATE INDEX `idx_oplog_action` ON `operation_log` (`action`);--> statement-breakpoint
CREATE INDEX `idx_oplog_target` ON `operation_log` (`target_type`,`target_id`);--> statement-breakpoint
CREATE TABLE `setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `staff` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`pin_hash` text NOT NULL,
	`role` text DEFAULT 'clerk' NOT NULL,
	`permissions` text DEFAULT '[]' NOT NULL,
	`avatar` text,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_staff_status` ON `staff` (`status`);