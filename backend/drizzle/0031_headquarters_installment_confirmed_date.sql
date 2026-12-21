ALTER TABLE `hq_installments` ADD `due_date_set_by` int unsigned;--> statement-breakpoint
ALTER TABLE `hq_installments` ADD `due_date_set_at` datetime(3);--> statement-breakpoint
ALTER TABLE `hq_installments` ADD CONSTRAINT `hq_installments_due_date_set_by_users_id_fk` FOREIGN KEY (`due_date_set_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;