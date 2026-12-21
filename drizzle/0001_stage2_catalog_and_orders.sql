CREATE TABLE `addon_service` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`price_type` text DEFAULT 'fixed' NOT NULL,
	`value` integer DEFAULT 0 NOT NULL,
	`is_urgent` integer DEFAULT 0 NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `addon_service_name_unique` ON `addon_service` (`name`);--> statement-breakpoint
CREATE TABLE `category` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`group_id` integer NOT NULL,
	`name` text NOT NULL,
	`pinyin` text DEFAULT '' NOT NULL,
	`icon` text,
	`is_common` integer DEFAULT 0 NOT NULL,
	`allow_discount` integer DEFAULT 1 NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `category_group`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_category_group` ON `category` (`group_id`,`sort`);--> statement-breakpoint
CREATE INDEX `idx_category_pinyin` ON `category` (`pinyin`);--> statement-breakpoint
CREATE TABLE `category_group` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_group_name_unique` ON `category_group` (`name`);--> statement-breakpoint
CREATE TABLE `dict_item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`extra` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_dict_type` ON `dict_item` (`type`,`sort`);--> statement-breakpoint
CREATE TABLE `price` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`service_type_id` integer NOT NULL,
	`price_mode` text DEFAULT 'piece' NOT NULL,
	`price` integer NOT NULL,
	`member_price` integer,
	`status` text DEFAULT 'active' NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_type_id`) REFERENCES `service_type`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_price_cat_srv` ON `price` (`category_id`,`service_type_id`);--> statement-breakpoint
CREATE TABLE `service_type` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`default_days` integer DEFAULT 3 NOT NULL,
	`allow_discount` integer DEFAULT 1 NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_type_name_unique` ON `service_type` (`name`);--> statement-breakpoint
CREATE TABLE `daily_counter` (
	`date` text PRIMARY KEY NOT NULL,
	`counter` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `held_order` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_name` text DEFAULT '' NOT NULL,
	`customer_phone` text DEFAULT '' NOT NULL,
	`item_count` integer DEFAULT 0 NOT NULL,
	`data_json` text NOT NULL,
	`staff_id` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `order_item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`item_no` text NOT NULL,
	`category_id` integer NOT NULL,
	`category_name` text NOT NULL,
	`service_type_id` integer NOT NULL,
	`service_type_name` text NOT NULL,
	`price_mode` text DEFAULT 'piece' NOT NULL,
	`unit_price` integer NOT NULL,
	`quantity_x100` integer DEFAULT 100 NOT NULL,
	`addons_json` text DEFAULT '[]' NOT NULL,
	`addon_amount` integer DEFAULT 0 NOT NULL,
	`original_amount` integer DEFAULT 0 NOT NULL,
	`final_amount` integer DEFAULT 0 NOT NULL,
	`member_card_id` integer,
	`color` text,
	`brand` text,
	`defects_json` text DEFAULT '[]' NOT NULL,
	`accessories_json` text DEFAULT '[]' NOT NULL,
	`is_urgent` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'RECEIVED' NOT NULL,
	`rack_no` text,
	`done_at` text,
	`picked_up_at` text,
	`pickup_staff_id` integer,
	`exception_type` text,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_type_id`) REFERENCES `service_type`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pickup_staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_item_item_no_unique` ON `order_item` (`item_no`);--> statement-breakpoint
CREATE INDEX `idx_item_order` ON `order_item` (`order_id`);--> statement-breakpoint
CREATE INDEX `idx_item_status` ON `order_item` (`status`);--> statement-breakpoint
CREATE INDEX `idx_item_rack` ON `order_item` (`rack_no`);--> statement-breakpoint
CREATE INDEX `idx_item_created` ON `order_item` (`created_at`);--> statement-breakpoint
CREATE TABLE `order_item_photo` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_item_id` integer NOT NULL,
	`file_path` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_item`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_photo_item` ON `order_item_photo` (`order_item_id`);--> statement-breakpoint
CREATE TABLE `order_item_status_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_item_id` integer NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`staff_id` integer NOT NULL,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_item_id`) REFERENCES `order_item`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_item_status_log` ON `order_item_status_log` (`order_item_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_no` text NOT NULL,
	`member_id` integer,
	`customer_name` text DEFAULT '' NOT NULL,
	`customer_phone` text DEFAULT '' NOT NULL,
	`total_count` integer DEFAULT 0 NOT NULL,
	`original_amount` integer DEFAULT 0 NOT NULL,
	`member_discount_amount` integer DEFAULT 0 NOT NULL,
	`order_discount_amount` integer DEFAULT 0 NOT NULL,
	`round_off_amount` integer DEFAULT 0 NOT NULL,
	`card_deduct_amount` integer DEFAULT 0 NOT NULL,
	`points_deduct_amount` integer DEFAULT 0 NOT NULL,
	`payable_amount` integer DEFAULT 0 NOT NULL,
	`paid_amount` integer DEFAULT 0 NOT NULL,
	`refunded_amount` integer DEFAULT 0 NOT NULL,
	`pay_status` text DEFAULT 'unpaid' NOT NULL,
	`order_status` text DEFAULT 'in_progress' NOT NULL,
	`expected_pickup_date` text NOT NULL,
	`is_urgent` integer DEFAULT 0 NOT NULL,
	`staff_id` integer NOT NULL,
	`remark` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`voided_at` text,
	`void_reason` text,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_no_unique` ON `orders` (`order_no`);--> statement-breakpoint
CREATE INDEX `idx_orders_created` ON `orders` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_orders_member` ON `orders` (`member_id`);--> statement-breakpoint
CREATE INDEX `idx_orders_phone` ON `orders` (`customer_phone`);--> statement-breakpoint
CREATE INDEX `idx_orders_status` ON `orders` (`order_status`,`pay_status`);--> statement-breakpoint
CREATE TABLE `payment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer,
	`recharge_id` integer,
	`member_card_id` integer,
	`biz_type` text NOT NULL,
	`pay_method` text NOT NULL,
	`amount` integer NOT NULL,
	`direction` text NOT NULL,
	`balance_principal` integer DEFAULT 0 NOT NULL,
	`balance_gift` integer DEFAULT 0 NOT NULL,
	`staff_id` integer NOT NULL,
	`shift_id` integer,
	`remark` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_payment_created` ON `payment` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_payment_shift` ON `payment` (`shift_id`);--> statement-breakpoint
CREATE INDEX `idx_payment_order` ON `payment` (`order_id`);--> statement-breakpoint
CREATE INDEX `idx_payment_biz_method` ON `payment` (`biz_type`,`pay_method`,`created_at`);