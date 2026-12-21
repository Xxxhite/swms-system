ALTER TABLE `headquarters_projects` ADD `manager_id` int unsigned;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `signer_id` int unsigned;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `source_id` int unsigned;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `signing_entity` varchar(150);--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `partner_id` int unsigned;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `partner_name_snapshot` varchar(150);--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `signed_on` date;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `start_date` date;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `end_date` date;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `district_code` varchar(24);--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `service_field_code` varchar(100);--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `contract_amount` decimal(14,2);--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `purpose` text;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD `status` varchar(32);--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD CONSTRAINT `headquarters_projects_manager_id_users_id_fk` FOREIGN KEY (`manager_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD CONSTRAINT `headquarters_projects_signer_id_users_id_fk` FOREIGN KEY (`signer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD CONSTRAINT `headquarters_projects_partner_id_resources_id_fk` FOREIGN KEY (`partner_id`) REFERENCES `resources`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `headquarters_projects` ADD CONSTRAINT `hq_project_district_fk` FOREIGN KEY (`district_code`) REFERENCES `administrative_regions`(`code`) ON DELETE no action ON UPDATE no action;