CREATE TABLE `hq_outcome_reviews` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`outcome_id` int unsigned NOT NULL,
	`round` int unsigned NOT NULL,
	`reviewer_id` int unsigned NOT NULL,
	`snapshot` json NOT NULL,
	`status` enum('PENDING','CONFIRMED','RETURNED') NOT NULL DEFAULT 'PENDING',
	`reason` varchar(500),
	`submitted_at` datetime(3) NOT NULL,
	`decided_at` datetime(3),
	CONSTRAINT `hq_outcome_reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_review_round_uq` UNIQUE(`outcome_id`,`round`)
);
--> statement-breakpoint
ALTER TABLE `hq_outcome_reviews` ADD CONSTRAINT `hq_outcome_reviews_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_outcome_reviews` ADD CONSTRAINT `hq_review_outcome_fk` FOREIGN KEY (`outcome_id`) REFERENCES `hq_outcomes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_review_reviewer_idx` ON `hq_outcome_reviews` (`reviewer_id`,`status`,`id`);