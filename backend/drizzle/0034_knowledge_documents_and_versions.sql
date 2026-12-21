CREATE TABLE `knowledge_documents` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`owner_org_id` int unsigned NOT NULL,
	`created_by` int unsigned NOT NULL,
	`published_version_id` int unsigned,
	`archived_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`version` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `knowledge_documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `knowledge_version_categories` (
	`version_id` int unsigned NOT NULL,
	`category_id` int unsigned NOT NULL,
	`category_name` varchar(100) NOT NULL,
	CONSTRAINT `knowledge_version_category_pk` PRIMARY KEY(`version_id`,`category_id`)
);
--> statement-breakpoint
CREATE TABLE `knowledge_versions` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`document_id` int unsigned NOT NULL,
	`revision` int unsigned NOT NULL,
	`title` varchar(150) NOT NULL,
	`summary` varchar(500) NOT NULL,
	`body` text NOT NULL,
	`keywords` varchar(500) NOT NULL,
	`service_field` varchar(100) NOT NULL DEFAULT '',
	`audience` varchar(100) NOT NULL DEFAULT '',
	`source_note` varchar(500) NOT NULL DEFAULT '',
	`storage_key` varchar(36),
	`file_name` varchar(255),
	`file_size` int unsigned,
	`file_type` varchar(100),
	`creator_id` int unsigned NOT NULL,
	`status` enum('DRAFT','PENDING','APPROVED','RETURNED') NOT NULL DEFAULT 'DRAFT',
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `knowledge_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `knowledge_doc_revision_uq` UNIQUE(`document_id`,`revision`)
);
--> statement-breakpoint
ALTER TABLE `knowledge_documents` ADD CONSTRAINT `knowledge_documents_owner_org_id_organizations_id_fk` FOREIGN KEY (`owner_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_documents` ADD CONSTRAINT `knowledge_documents_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_version_categories` ADD CONSTRAINT `knowledge_ver_version_fk` FOREIGN KEY (`version_id`) REFERENCES `knowledge_versions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_version_categories` ADD CONSTRAINT `knowledge_ver_category_fk` FOREIGN KEY (`category_id`) REFERENCES `knowledge_categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_versions` ADD CONSTRAINT `knowledge_versions_document_id_knowledge_documents_id_fk` FOREIGN KEY (`document_id`) REFERENCES `knowledge_documents`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `knowledge_versions` ADD CONSTRAINT `knowledge_versions_creator_id_users_id_fk` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `knowledge_document_org` ON `knowledge_documents` (`owner_org_id`,`archived_at`);--> statement-breakpoint
CREATE INDEX `knowledge_version_cat_idx` ON `knowledge_version_categories` (`category_id`);