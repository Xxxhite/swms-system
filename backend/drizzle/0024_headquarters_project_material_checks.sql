CREATE TABLE `hq_material_files` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`material_id` int unsigned NOT NULL,
	`revision` int unsigned NOT NULL,
	`name` varchar(255) NOT NULL,
	`storage_key` varchar(100) NOT NULL,
	`size` int unsigned NOT NULL,
	`content_type` varchar(150) NOT NULL,
	`uploaded_by` int unsigned NOT NULL,
	`uploaded_at` datetime(3) NOT NULL,
	`checked_by` int unsigned,
	`checked_at` datetime(3),
	`review_status` enum('ACCEPTED','RETURNED'),
	`review_reason` varchar(500),
	CONSTRAINT `hq_material_files_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_material_files_storage_key_unique` UNIQUE(`storage_key`),
	CONSTRAINT `hq_material_file_rev_uq` UNIQUE(`material_id`,`revision`)
);
--> statement-breakpoint
CREATE TABLE `hq_materials` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`name` varchar(150) NOT NULL,
	`required` boolean NOT NULL,
	`responsible_id` int unsigned NOT NULL,
	`current_revision` int unsigned NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `hq_materials_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_material_name_uq` UNIQUE(`project_id`,`name`)
);
--> statement-breakpoint
ALTER TABLE `hq_material_files` ADD CONSTRAINT `hq_material_files_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_material_files` ADD CONSTRAINT `hq_material_files_checked_by_users_id_fk` FOREIGN KEY (`checked_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_material_files` ADD CONSTRAINT `hq_material_file_fk` FOREIGN KEY (`material_id`) REFERENCES `hq_materials`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_materials` ADD CONSTRAINT `hq_materials_responsible_id_users_id_fk` FOREIGN KEY (`responsible_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_materials` ADD CONSTRAINT `hq_material_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;