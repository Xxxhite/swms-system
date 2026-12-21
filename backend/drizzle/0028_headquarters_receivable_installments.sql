CREATE TABLE `hq_installments` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`project_id` int unsigned NOT NULL,
	`name` varchar(150) NOT NULL,
	`amount` decimal(14,2) NOT NULL,
	`due_date` date,
	`payment_condition` varchar(500),
	`is_tail` boolean NOT NULL DEFAULT false,
	`position` int unsigned NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `hq_installments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `hq_installments` ADD CONSTRAINT `hq_installment_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_installment_project_idx` ON `hq_installments` (`project_id`,`active`,`position`);