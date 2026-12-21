CREATE TABLE `hq_metric_targets` (
	`metric_id` int unsigned NOT NULL,
	`kind` enum('QUANTITATIVE','QUALITATIVE') NOT NULL,
	`quantity` decimal(12,2),
	`criterion` text,
	CONSTRAINT `hq_metric_targets_metric_id` PRIMARY KEY(`metric_id`),
	CONSTRAINT `hq_target_variant_ck` CHECK(
      (`hq_metric_targets`.`kind` = 'QUANTITATIVE' and `hq_metric_targets`.`quantity` is not null and `hq_metric_targets`.`quantity` > 0 and `hq_metric_targets`.`criterion` is null)
      or (`hq_metric_targets`.`kind` = 'QUALITATIVE' and `hq_metric_targets`.`quantity` is null and `hq_metric_targets`.`criterion` is not null and char_length(trim(`hq_metric_targets`.`criterion`)) > 0)
    )
);
--> statement-breakpoint
ALTER TABLE `hq_metric_targets` ADD CONSTRAINT `hq_target_metric_fk` FOREIGN KEY (`metric_id`) REFERENCES `hq_project_metrics`(`id`) ON DELETE no action ON UPDATE no action;