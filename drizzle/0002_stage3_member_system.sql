CREATE TABLE `card_template` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`price` integer NOT NULL,
	`total_times` integer NOT NULL,
	`valid_days` integer DEFAULT 365 NOT NULL,
	`applicable_rules_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `member` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`phone` text NOT NULL,
	`name` text NOT NULL,
	`pinyin` text DEFAULT '' NOT NULL,
	`gender` text DEFAULT 'unknown' NOT NULL,
	`birthday` text,
	`address` text,
	`level_id` integer NOT NULL,
	`principal_balance` integer DEFAULT 0 NOT NULL,
	`gift_balance` integer DEFAULT 0 NOT NULL,
	`points` integer DEFAULT 0 NOT NULL,
	`total_recharge` integer DEFAULT 0 NOT NULL,
	`total_consume` integer DEFAULT 0 NOT NULL,
	`visit_count` integer DEFAULT 0 NOT NULL,
	`last_visit_at` text,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`remark` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_by` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`level_id`) REFERENCES `member_level`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `member_phone_unique` ON `member` (`phone`);--> statement-breakpoint
CREATE INDEX `idx_member_pinyin` ON `member` (`pinyin`);--> statement-breakpoint
CREATE INDEX `idx_member_level` ON `member` (`level_id`);--> statement-breakpoint
CREATE INDEX `idx_member_last_visit` ON `member` (`last_visit_at`);--> statement-breakpoint
CREATE INDEX `idx_member_birthday` ON `member` (`birthday`);--> statement-breakpoint
CREATE TABLE `member_balance_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_id` integer NOT NULL,
	`type` text NOT NULL,
	`principal_change` integer DEFAULT 0 NOT NULL,
	`gift_change` integer DEFAULT 0 NOT NULL,
	`principal_before` integer NOT NULL,
	`gift_before` integer NOT NULL,
	`principal_after` integer NOT NULL,
	`gift_after` integer NOT NULL,
	`order_id` integer,
	`recharge_id` integer,
	`staff_id` integer NOT NULL,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bal_log_member` ON `member_balance_log` (`member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_bal_log_order` ON `member_balance_log` (`order_id`);--> statement-breakpoint
CREATE TABLE `member_card` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_id` integer NOT NULL,
	`template_id` integer NOT NULL,
	`name` text NOT NULL,
	`applicable_rules_json` text DEFAULT '[]' NOT NULL,
	`total_times` integer NOT NULL,
	`remaining_times` integer NOT NULL,
	`paid_amount` integer DEFAULT 0 NOT NULL,
	`expires_at` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`template_id`) REFERENCES `card_template`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_member_card_member` ON `member_card` (`member_id`,`status`);--> statement-breakpoint
CREATE TABLE `member_card_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_card_id` integer NOT NULL,
	`order_id` integer,
	`order_item_id` integer,
	`times_change` integer NOT NULL,
	`remaining_after` integer NOT NULL,
	`staff_id` integer NOT NULL,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`member_card_id`) REFERENCES `member_card`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_item`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_card_log_card` ON `member_card_log` (`member_card_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `member_level` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`discount_rate` integer DEFAULT 1000 NOT NULL,
	`min_recharge` integer DEFAULT 0 NOT NULL,
	`min_consume` integer DEFAULT 0 NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `member_level_name_unique` ON `member_level` (`name`);--> statement-breakpoint
CREATE TABLE `points_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_id` integer NOT NULL,
	`type` text NOT NULL,
	`points_change` integer NOT NULL,
	`points_after` integer NOT NULL,
	`order_id` integer,
	`staff_id` integer NOT NULL,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_points_member` ON `points_log` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `recharge_record` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_id` integer NOT NULL,
	`rule_id` integer,
	`pay_amount` integer NOT NULL,
	`gift_amount` integer DEFAULT 0 NOT NULL,
	`pay_method` text NOT NULL,
	`staff_id` integer NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`revoked_at` text,
	`revoke_reason` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rule_id`) REFERENCES `recharge_rule`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_recharge_member` ON `recharge_record` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `recharge_rule` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`pay_amount` integer NOT NULL,
	`gift_amount` integer DEFAULT 0 NOT NULL,
	`gift_card_template_id` integer,
	`upgrade_level_id` integer,
	`sort` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	FOREIGN KEY (`upgrade_level_id`) REFERENCES `member_level`(`id`) ON UPDATE no action ON DELETE no action
);
