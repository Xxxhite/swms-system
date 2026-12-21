ALTER TABLE `hq_outcomes` ADD `source_key` varchar(64);--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD `replaces_id` int unsigned;--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD `correction_reason` varchar(500);--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD CONSTRAINT `hq_outcome_replaces_uq` UNIQUE(`replaces_id`);--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD CONSTRAINT `hq_outcome_metric_source_uq` UNIQUE(`metric_id`,`source_key`);--> statement-breakpoint
ALTER TABLE `hq_outcomes` ADD CONSTRAINT `hq_outcome_replaces_fk` FOREIGN KEY (`replaces_id`) REFERENCES `hq_outcomes`(`id`) ON DELETE no action ON UPDATE no action;