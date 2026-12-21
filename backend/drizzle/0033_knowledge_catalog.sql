CREATE TABLE `knowledge_categories` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`owner_org_id` int unsigned NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` varchar(500) NOT NULL DEFAULT '',
	`created_by` int unsigned NOT NULL,
	`archived_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `knowledge_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `knowledge_category_org_name` UNIQUE(`owner_org_id`,`name`)
);
--> statement-breakpoint
ALTER TABLE `knowledge_categories` ADD CONSTRAINT `knowledge_categories_owner_org_id_organizations_id_fk` FOREIGN KEY (`owner_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_categories` ADD CONSTRAINT `knowledge_categories_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `knowledge_category_scope` ON `knowledge_categories` (`owner_org_id`,`archived_at`);