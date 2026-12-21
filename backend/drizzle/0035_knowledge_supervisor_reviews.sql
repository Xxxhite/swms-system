CREATE TABLE `knowledge_review_requests` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`kind` enum('CATEGORY_RENAME','CATEGORY_REMOVE','DOCUMENT_PUBLISH','DOCUMENT_REMOVE') NOT NULL,
	`category_id` int unsigned,
	`document_id` int unsigned,
	`version_id` int unsigned,
	`owner_org_id` int unsigned NOT NULL,
	`applicant_id` int unsigned NOT NULL,
	`reviewer_id` int unsigned NOT NULL,
	`base_version` int unsigned NOT NULL,
	`original_label` varchar(150) NOT NULL,
	`proposed_name` varchar(100),
	`proposed_description` varchar(500),
	`reason` varchar(500) NOT NULL,
	`status` enum('PENDING','APPROVED','RETURNED') NOT NULL DEFAULT 'PENDING',
	`decision_reason` varchar(500),
	`decided_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `knowledge_review_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `knowledge_review_requests` ADD CONSTRAINT `knowledge_review_requests_owner_org_id_organizations_id_fk` FOREIGN KEY (`owner_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_review_requests` ADD CONSTRAINT `knowledge_review_requests_applicant_id_users_id_fk` FOREIGN KEY (`applicant_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_review_requests` ADD CONSTRAINT `knowledge_review_requests_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_review_requests` ADD CONSTRAINT `knowledge_review_cat_fk` FOREIGN KEY (`category_id`) REFERENCES `knowledge_categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_review_requests` ADD CONSTRAINT `knowledge_review_doc_fk` FOREIGN KEY (`document_id`) REFERENCES `knowledge_documents`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_review_requests` ADD CONSTRAINT `knowledge_review_ver_fk` FOREIGN KEY (`version_id`) REFERENCES `knowledge_versions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `knowledge_review_reviewer` ON `knowledge_review_requests` (`reviewer_id`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `knowledge_review_category` ON `knowledge_review_requests` (`category_id`,`status`);--> statement-breakpoint
CREATE INDEX `knowledge_review_document` ON `knowledge_review_requests` (`document_id`,`status`);