CREATE TABLE `headquarters_project_members` (
	`project_id` int unsigned NOT NULL,
	`user_id` int unsigned NOT NULL,
	`role` enum('MEMBER','SUPERVISOR') NOT NULL,
	CONSTRAINT `hq_project_member_pk` PRIMARY KEY(`project_id`,`user_id`)
);
--> statement-breakpoint
ALTER TABLE `headquarters_project_members` ADD CONSTRAINT `hq_members_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `headquarters_project_members` ADD CONSTRAINT `headquarters_project_members_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hq_members_user` ON `headquarters_project_members` (`user_id`);