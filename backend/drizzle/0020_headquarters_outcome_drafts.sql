CREATE TABLE `hq_outcomes` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`metric_id` int unsigned NOT NULL,
	`created_by` int unsigned NOT NULL,
	`service_date` date NOT NULL,
	`source_description` varchar(500) NOT NULL,
	`quantity` decimal(12,2),
	`description` text,
	`request_key` varchar(64) NOT NULL,
	`status` varchar(32) NOT NULL DEFAULT 'DRAFT',
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `hq_outcomes_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_outcome_request_uq` UNIQUE(`created_by`,`request_key`),
	CONSTRAINT `hq_outcome_variant_ck` CHECK(
      (`hq_outcomes`.`quantity` is not null and `hq_outcomes`.`quantity` >= 0 and `hq_outcomes`.`description` is null)
      or (`hq_outcomes`.`quantity` is null and `hq_outcomes`.`description` is not null and char_length(trim(`hq_outcomes`.`description`)) > 0)
    )
);
--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD CONSTRAINT `hq_outcomes_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD CONSTRAINT `hq_outcome_metric_fk` FOREIGN KEY (`metric_id`) REFERENCES `hq_project_metrics`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_outcome_owner_id_idx` ON `hq_outcomes` (`created_by`,`id`);