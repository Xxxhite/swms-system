CREATE TABLE `headquarters_project_tags` (
	`project_id` int unsigned NOT NULL,
	`kind` enum('OBJECT','BRAND') NOT NULL,
	`code` varchar(100) NOT NULL,
	CONSTRAINT `hq_project_tag_pk` PRIMARY KEY(`project_id`,`kind`,`code`)
);
--> statement-breakpoint
ALTER TABLE `headquarters_project_tags` ADD CONSTRAINT `hq_tags_project_fk` FOREIGN KEY (`project_id`) REFERENCES `headquarters_projects`(`id`) ON DELETE no action ON UPDATE no action;