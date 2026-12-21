import {
  boolean,
  date,
  datetime,
  foreignKey,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
  index,
} from "drizzle-orm/mysql-core"
import { users } from "./identity"
import { projects, headquartersProjects, businessTimestamps } from "./project"
/** 合同附件在授权项目内直接绑定，磁盘存储键只供服务器读取。 */
export const contractFiles = mysqlTable(
  "contract_files",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => projects.id),
    name: varchar("name", { length: 255 }).notNull(),
    storageKey: varchar("storage_key", { length: 100 }).notNull().unique(),
    size: int("size", { unsigned: true }).notNull(),
    contentType: varchar("content_type", { length: 150 }).notNull(),
    sha256: varchar("sha256", { length: 64 }).notNull(),
    uploadedBy: int("uploaded_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    deletedAt: datetime("deleted_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [index("contract_file_project").on(t.projectId)],
)

/** 总部项目材料清单，必需性与责任人由有权人员按项目配置。 */
export const headquartersMaterials = mysqlTable(
  "hq_materials",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    name: varchar("name", { length: 150 }).notNull(),
    required: boolean("required").notNull(),
    responsibleId: int("responsible_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    currentRevision: int("current_revision", { unsigned: true }).notNull().default(0),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_material_project_fk",
    }),
    uniqueIndex("hq_material_name_uq").on(t.projectId, t.name),
  ],
)

export const headquartersMaterialFiles = mysqlTable(
  "hq_material_files",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    materialId: int("material_id", { unsigned: true }).notNull(),
    revision: int("revision", { unsigned: true }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    storageKey: varchar("storage_key", { length: 100 }).notNull().unique(),
    size: int("size", { unsigned: true }).notNull(),
    contentType: varchar("content_type", { length: 150 }).notNull(),
    uploadedBy: int("uploaded_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    uploadedAt: datetime("uploaded_at", { mode: "date", fsp: 3 }).notNull(),
    checkedBy: int("checked_by", { unsigned: true }).references(() => users.id),
    checkedAt: datetime("checked_at", { mode: "date", fsp: 3 }),
    reviewStatus: mysqlEnum("review_status", ["ACCEPTED", "RETURNED"]),
    reviewReason: varchar("review_reason", { length: 500 }),
  },
  (t) => [
    foreignKey({
      columns: [t.materialId],
      foreignColumns: [headquartersMaterials.id],
      name: "hq_material_file_fk",
    }),
    uniqueIndex("hq_material_file_rev_uq").on(t.materialId, t.revision),
  ],
)

/** 可选阶段评估，不改项目基线或审批状态。 */
export const headquartersAssessments = mysqlTable(
  "hq_assessments",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    phase: mysqlEnum("phase", ["MIDTERM", "CLOSURE"]).notNull(),
    subject: varchar("subject", { length: 150 }).notNull(),
    assessmentDate: date("assessment_date", { mode: "string" }).notNull(),
    conclusion: varchar("conclusion", { length: 1000 }).notNull(),
    notes: text("notes"),
    materialFileId: int("material_file_id", { unsigned: true }),
    recordedBy: int("recorded_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_assess_project_fk",
    }),
    foreignKey({
      columns: [t.materialFileId],
      foreignColumns: [headquartersMaterialFiles.id],
      name: "hq_assess_file_fk",
    }),
    index("hq_assess_project_idx").on(t.projectId, t.id),
  ],
)
