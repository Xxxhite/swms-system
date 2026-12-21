CREATE TABLE `hq_followups` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`source_kind` enum('OUTCOME','RECEIVABLE') NOT NULL,
	`source_id` int unsigned NOT NULL,
	`title` varchar(150) NOT NULL,
	`notes` varchar(2000) NOT NULL,
	`due_date` date NOT NULL,
	`owner_id` int unsigned NOT NULL,
	`created_by` int unsigned NOT NULL,
	`request_key` varchar(64) NOT NULL,
	`result` varchar(2000),
	`completed_by` int unsigned,
	`completed_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `hq_followups_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_followups_request_uq` UNIQUE(`created_by`,`request_key`)
);
--> statement-breakpoint
ALTER TABLE `hq_followups` ADD CONSTRAINT `hq_followups_project_id_headquarters_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_followups` ADD CONSTRAINT `hq_followups_owner_id_users_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_followups` ADD CONSTRAINT `hq_followups_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_followups` ADD CONSTRAINT `hq_followups_completed_by_users_id_fk` FOREIGN KEY (`completed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_followups_scope_due` ON `hq_followups` (`project_id`,`owner_id`,`completed_at`,`due_date`);