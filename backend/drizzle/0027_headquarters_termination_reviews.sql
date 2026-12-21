CREATE TABLE `hq_terminations` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`applicant_id` int unsigned NOT NULL,
	`reviewer_id` int unsigned NOT NULL,
	`baseline_version` int unsigned NOT NULL,
	`reason` varchar(1000) NOT NULL,
	`status` enum('PENDING','APPROVED','RETURNED') NOT NULL DEFAULT 'PENDING',
	`submitted_at` datetime(3) NOT NULL,
	`decided_at` datetime(3),
	`review_reason` varchar(500),
	CONSTRAINT `hq_terminations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `hq_terminations` ADD CONSTRAINT `hq_terminations_applicant_id_users_id_fk` FOREIGN KEY (`applicant_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_terminations` ADD CONSTRAINT `hq_terminations_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_terminations` ADD CONSTRAINT `hq_terminate_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_terminate_project_idx` ON `hq_terminations` (`project_id`,`id`);--> statement-breakpoint
CREATE INDEX `hq_terminate_reviewer_idx` ON `hq_terminations` (`reviewer_id`,`status`,`id`);