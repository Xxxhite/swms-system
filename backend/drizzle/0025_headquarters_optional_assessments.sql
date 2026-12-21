CREATE TABLE `hq_assessments` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`phase` enum('MIDTERM','CLOSURE') NOT NULL,
	`subject` varchar(150) NOT NULL,
	`assessment_date` date NOT NULL,
	`conclusion` varchar(1000) NOT NULL,
	`notes` text,
	`material_file_id` int unsigned,
	`recorded_by` int unsigned NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `hq_assessments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `hq_assessments` ADD CONSTRAINT `hq_assessments_recorded_by_users_id_fk` FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_assessments` ADD CONSTRAINT `hq_assess_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_assessments` ADD CONSTRAINT `hq_assess_file_fk` FOREIGN KEY (`material_file_id`) REFERENCES `hq_material_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_assess_project_idx` ON `hq_assessments` (`project_id`,`id`);