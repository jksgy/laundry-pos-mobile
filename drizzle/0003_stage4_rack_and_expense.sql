CREATE TABLE `expense` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category` text NOT NULL,
	`amount` integer NOT NULL,
	`pay_method` text DEFAULT 'cash' NOT NULL,
	`occurred_at` text NOT NULL,
	`order_id` integer,
	`order_item_id` integer,
	`staff_id` integer NOT NULL,
	`shift_id` integer,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_item`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_expense_occurred` ON `expense` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_expense_category` ON `expense` (`category`);--> statement-breakpoint
CREATE TABLE `rack` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rack_no` text NOT NULL,
	`row_code` text NOT NULL,
	`slot_no` integer NOT NULL,
	`status` text DEFAULT 'free' NOT NULL,
	`order_item_id` integer,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_item`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rack_rack_no_unique` ON `rack` (`rack_no`);--> statement-breakpoint
CREATE INDEX `idx_rack_status` ON `rack` (`status`);--> statement-breakpoint
CREATE INDEX `idx_rack_row_slot` ON `rack` (`row_code`,`slot_no`);