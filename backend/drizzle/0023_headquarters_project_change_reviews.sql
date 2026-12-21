CREATE TABLE `hq_project_changes` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`applicant_id` int unsigned NOT NULL,
	`reviewer_id` int unsigned NOT NULL,
	`base_version` int unsigned NOT NULL,
	`resulting_version` int unsigned,
	`before_values` json NOT NULL,
	`after_values` json NOT NULL,
	`reason` varchar(500) NOT NULL,
	`status` enum('PENDING','APPROVED','RETURNED') NOT NULL DEFAULT 'PENDING',
	`submitted_at` datetime(3) NOT NULL,
	`decided_at` datetime(3),
	`review_reason` varchar(500),
	CONSTRAINT `hq_project_changes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `hq_project_changes` ADD CONSTRAINT `hq_project_changes_applicant_id_users_id_fk` FOREIGN KEY (`applicant_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_project_changes` ADD CONSTRAINT `hq_project_changes_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_project_changes` ADD CONSTRAINT `hq_change_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_change_project_status_idx` ON `hq_project_changes` (`project_id`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `hq_change_reviewer_status_idx` ON `hq_project_changes` (`reviewer_id`,`status`,`id`);