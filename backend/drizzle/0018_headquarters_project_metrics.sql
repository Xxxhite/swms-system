CREATE TABLE `hq_metric_standards` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`name` varchar(150) NOT NULL,
	`unit` varchar(20) NOT NULL,
	`definition` text NOT NULL,
	CONSTRAINT `hq_metric_standards_id` PRIMARY KEY(`id`),
	CONSTRAINT `hq_metric_standards_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `hq_project_metrics` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`name` varchar(150) NOT NULL,
	`unit` varchar(20) NOT NULL,
	`definition` text NOT NULL,
	`standard_id` int unsigned,
	CONSTRAINT `hq_project_metrics_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `hq_project_metrics` ADD CONSTRAINT `hq_project_metrics_standard_id_hq_metric_standards_id_fk` FOREIGN KEY (`standard_id`) REFERENCES `hq_metric_standards`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hq_project_metrics` ADD CONSTRAINT `hq_metric_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_metric_project_idx` ON `hq_project_metrics` (`project_id`);