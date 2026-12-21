CREATE TABLE `hq_closures` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`applicant_id` int unsigned NOT NULL,
	`reviewer_id` int unsigned NOT NULL,
	`base_version` int unsigned NOT NULL,
	`report` text NOT NULL,
	`actual_date` date NOT NULL,
	`actual_amount` decimal(14,2) NOT NULL,
	`baseline_amount` decimal(14,2),
	`difference_reason` varchar(1000),
	`shortfall_reason` varchar(1000),
	`snapshot` json NOT NULL,
	`status` enum('PENDING','APPROVED','RETURNED') NOT NULL DEFAULT 'PENDING',
	`submitted_at` datetime(3) NOT NULL,
	`decided_at` datetime(3),
	`review_reason` varchar(500),
	CONSTRAINT `hq_closures_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `hq_closures` ADD CONSTRAINT `hq_closures_applicant_id_users_id_fk` FOREIGN KEY (`applicant_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_closures` ADD CONSTRAINT `hq_closures_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_closures` ADD CONSTRAINT `hq_closure_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_closure_project_idx` ON `hq_closures` (`project_id`,`id`);--> statement-breakpoint
CREATE INDEX `hq_closure_reviewer_idx` ON `hq_closures` (`reviewer_id`,`status`,`id`);