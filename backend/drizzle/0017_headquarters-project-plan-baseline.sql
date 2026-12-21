CREATE TABLE `headquarters_project_plans` (
	`project_id` int unsigned NOT NULL,
	`summary` text NOT NULL,
	`milestones` json NOT NULL,
	`confirmed_at` datetime(3),
	`confirmed_by` int unsigned,
	CONSTRAINT `headquarters_project_plans_project_id` PRIMARY KEY(`project_id`)
);
--> statement-breakpoint
ALTER TABLE `headquarters_project_plans` ADD CONSTRAINT `headquarters_project_plans_confirmed_by_users_id_fk` FOREIGN KEY (`confirmed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `headquarters_project_plans` ADD CONSTRAINT `hq_plan_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;