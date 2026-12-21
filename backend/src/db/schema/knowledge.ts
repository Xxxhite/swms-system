import {
  datetime,
  foreignKey,
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
  text,
  primaryKey,
  mysqlEnum,
} from "drizzle-orm/mysql-core"
import { organizations, users } from "./identity"
import { businessTimestamps } from "./project"

export const knowledgeCategories = mysqlTable(
  "knowledge_categories",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    ownerOrgId: int("owner_org_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    name: varchar("name", { length: 100 }).notNull(),
    description: varchar("description", { length: 500 }).notNull().default(""),
    createdBy: int("created_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    archivedAt: datetime("archived_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [
    uniqueIndex("knowledge_category_org_name").on(t.ownerOrgId, t.name),
    index("knowledge_category_scope").on(t.ownerOrgId, t.archivedAt),
  ],
)

export const knowledgeDocuments = mysqlTable(
  "knowledge_documents",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    ownerOrgId: int("owner_org_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    createdBy: int("created_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    publishedVersionId: int("published_version_id", { unsigned: true }),
    archivedAt: datetime("archived_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [index("knowledge_document_org").on(t.ownerOrgId, t.archivedAt)],
)

export const knowledgeVersions = mysqlTable(
  "knowledge_versions",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    documentId: int("document_id", { unsigned: true })
      .notNull()
      .references(() => knowledgeDocuments.id),
    revision: int("revision", { unsigned: true }).notNull(),
    title: varchar("title", { length: 150 }).notNull(),
    summary: varchar("summary", { length: 500 }).notNull(),
    body: text("body").notNull(),
    keywords: varchar("keywords", { length: 500 }).notNull(),
    serviceField: varchar("service_field", { length: 100 }).notNull().default(""),
    audience: varchar("audience", { length: 100 }).notNull().default(""),
    sourceNote: varchar("source_note", { length: 500 }).notNull().default(""),
    storageKey: varchar("storage_key", { length: 36 }),
    fileName: varchar("file_name", { length: 255 }),
    fileSize: int("file_size", { unsigned: true }),
    fileType: varchar("file_type", { length: 100 }),
    creatorId: int("creator_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    status: mysqlEnum("status", ["DRAFT", "PENDING", "APPROVED", "RETURNED"])
      .notNull()
      .default("DRAFT"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex("knowledge_doc_revision_uq").on(t.documentId, t.revision)],
)

export const knowledgeVersionCategories = mysqlTable(
  "knowledge_version_categories",
  {
    versionId: int("version_id", { unsigned: true }).notNull(),
    categoryId: int("category_id", { unsigned: true }).notNull(),
    categoryName: varchar("category_name", { length: 100 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.versionId, t.categoryId], name: "knowledge_version_category_pk" }),
    index("knowledge_version_cat_idx").on(t.categoryId),
    foreignKey({
      name: "knowledge_ver_version_fk",
      columns: [t.versionId],
      foreignColumns: [knowledgeVersions.id],
    }),
    foreignKey({
      name: "knowledge_ver_category_fk",
      columns: [t.categoryId],
      foreignColumns: [knowledgeCategories.id],
    }),
  ],
)

export const knowledgeReviewRequests = mysqlTable(
  "knowledge_review_requests",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    kind: mysqlEnum("kind", [
      "CATEGORY_RENAME",
      "CATEGORY_REMOVE",
      "DOCUMENT_PUBLISH",
      "DOCUMENT_REMOVE",
    ]).notNull(),
    categoryId: int("category_id", { unsigned: true }),
    documentId: int("document_id", { unsigned: true }),
    versionId: int("version_id", { unsigned: true }),
    ownerOrgId: int("owner_org_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    applicantId: int("applicant_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    reviewerId: int("reviewer_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    baseVersion: int("base_version", { unsigned: true }).notNull(),
    originalLabel: varchar("original_label", { length: 150 }).notNull(),
    proposedName: varchar("proposed_name", { length: 100 }),
    proposedDescription: varchar("proposed_description", { length: 500 }),
    reason: varchar("reason", { length: 500 }).notNull(),
    status: mysqlEnum("status", ["PENDING", "APPROVED", "RETURNED"]).notNull().default("PENDING"),
    decisionReason: varchar("decision_reason", { length: 500 }),
    decidedAt: datetime("decided_at", { mode: "date", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "knowledge_review_cat_fk",
      columns: [t.categoryId],
      foreignColumns: [knowledgeCategories.id],
    }),
    foreignKey({
      name: "knowledge_review_doc_fk",
      columns: [t.documentId],
      foreignColumns: [knowledgeDocuments.id],
    }),
    foreignKey({
      name: "knowledge_review_ver_fk",
      columns: [t.versionId],
      foreignColumns: [knowledgeVersions.id],
    }),
    index("knowledge_review_reviewer").on(t.reviewerId, t.status, t.id),
    index("knowledge_review_category").on(t.categoryId, t.status),
    index("knowledge_review_document").on(t.documentId, t.status),
  ],
)

export const knowledgeDownloadEvents = mysqlTable(
  "knowledge_download_events",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    documentId: int("document_id", { unsigned: true }).notNull(),
    versionId: int("version_id", { unsigned: true }).notNull(),
    requestId: int("request_id", { unsigned: true }),
    actorId: int("actor_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    occurredAt: datetime("occurred_at", { mode: "date", fsp: 3 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "knowledge_download_doc_fk",
      columns: [t.documentId],
      foreignColumns: [knowledgeDocuments.id],
    }),
    foreignKey({
      name: "knowledge_download_ver_fk",
      columns: [t.versionId],
      foreignColumns: [knowledgeVersions.id],
    }),
    foreignKey({
      name: "knowledge_download_req_fk",
      columns: [t.requestId],
      foreignColumns: [knowledgeReviewRequests.id],
    }),
    index("knowledge_download_doc_time_idx").on(t.documentId, t.occurredAt, t.id),
  ],
)
