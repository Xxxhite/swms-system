CREATE TABLE `knowledge_download_events` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`document_id` int unsigned NOT NULL,
	`version_id` int unsigned NOT NULL,
	`request_id` int unsigned,
	`actor_id` int unsigned NOT NULL,
	`occurred_at` datetime(3) NOT NULL,
	CONSTRAINT `knowledge_download_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `knowledge_download_events` ADD CONSTRAINT `knowledge_download_events_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_download_events` ADD CONSTRAINT `knowledge_download_doc_fk` FOREIGN KEY (`document_id`) REFERENCES `knowledge_documents`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_download_events` ADD CONSTRAINT `knowledge_download_ver_fk` FOREIGN KEY (`version_id`) REFERENCES `knowledge_versions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_download_events` ADD CONSTRAINT `knowledge_download_req_fk` FOREIGN KEY (`request_id`) REFERENCES `knowledge_review_requests`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `knowledge_download_doc_time_idx` ON `knowledge_download_events` (`document_id`,`occurred_at`,`id`);