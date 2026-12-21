CREATE TABLE `hq_receipts` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`installment_id` int unsigned NOT NULL,
	`amount` decimal(14,2) NOT NULL,
	`received_date` date NOT NULL,
	`recorded_by` int unsigned NOT NULL,
	`request_key` varchar(64) NOT NULL,
	`status` enum('EFFECTIVE','PENDING','RETURNED','SUPERSEDED') NOT NULL,
	`replaces_id` int unsigned,
	`reason` varchar(500),
	`reviewer_id` int unsigned,
	`review_comment` varchar(500),
	`reviewed_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `hq_receipts_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_receipts_request_uq` UNIQUE(`recorded_by`,`request_key`)
);
--> statement-breakpoint
ALTER TABLE `hq_receipts` ADD CONSTRAINT `hq_receipts_recorded_by_users_id_fk` FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_receipts` ADD CONSTRAINT `hq_receipts_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_receipts` ADD CONSTRAINT `hq_receipts_installment_fk` FOREIGN KEY (`installment_id`) REFERENCES `hq_installments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_receipts` ADD CONSTRAINT `hq_receipts_replaces_fk` FOREIGN KEY (`replaces_id`) REFERENCES `hq_receipts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_receipts_installment_idx` ON `hq_receipts` (`installment_id`,`status`);--> statement-breakpoint
CREATE INDEX `hq_receipts_replaces_idx` ON `hq_receipts` (`replaces_id`,`status`);--> statement-breakpoint
CREATE INDEX `hq_receipts_review_idx` ON `hq_receipts` (`reviewer_id`,`status`);