CREATE TABLE `consumable` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`unit` text DEFAULT '瓶' NOT NULL,
	`spec` text,
	`stock` integer DEFAULT 0 NOT NULL,
	`min_stock` integer DEFAULT 5 NOT NULL,
	`unit_price_fen` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `consumable_name_unique` ON `consumable` (`name`);--> statement-breakpoint
CREATE TABLE `consumable_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`consumable_id` integer NOT NULL,
	`type` text NOT NULL,
	`quantity` integer NOT NULL,
	`stock_after` integer NOT NULL,
	`staff_id` integer NOT NULL,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`consumable_id`) REFERENCES `consumable`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_consumable_log_item` ON `consumable_log` (`consumable_id`,`created_at`);