CREATE TABLE `shift` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`staff_id` integer NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`opening_cash_fen` integer DEFAULT 0 NOT NULL,
	`expected_cash_fen` integer DEFAULT 0 NOT NULL,
	`actual_cash_fen` integer,
	`cash_diff_fen` integer DEFAULT 0 NOT NULL,
	`diff_reason` text,
	`summary_json` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_shift_staff_status` ON `shift` (`staff_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_shift_start` ON `shift` (`start_at`);