import {
  foreignKey,
  date,
  datetime,
  decimal,
  int,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  varchar,
  index,
  json,
} from "drizzle-orm/mysql-core"
import { organizations, users } from "../identity"
import { administrativeRegions } from "../region"
import { resources } from "../resource"
import { businessTimestamps } from "../shared"

/** 总部与基金项目主表、项目成员、标签及实施计划。 */
export const headquartersProjects = mysqlTable(
  "headquarters_projects",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    code: varchar("code", { length: 32 }).notNull().unique(),
    name: varchar("name", { length: 150 }).notNull(),
    category: mysqlEnum("category", ["HEADQUARTERS", "FUND"]).notNull(),
    ownerOrgId: int("owner_org_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    directorId: int("director_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    legacyProjectId: int("legacy_project_id", { unsigned: true }).unique(),
    managerId: int("manager_id", { unsigned: true }).references(() => users.id),
    signerId: int("signer_id", { unsigned: true }).references(() => users.id),
    sourceId: int("source_id", { unsigned: true }),
    signingEntity: varchar("signing_entity", { length: 150 }),
    partnerId: int("partner_id", { unsigned: true }).references(() => resources.id),
    partnerNameSnapshot: varchar("partner_name_snapshot", { length: 150 }),
    signedOn: date("signed_on", { mode: "string" }),
    startDate: date("start_date", { mode: "string" }),
    endDate: date("end_date", { mode: "string" }),
    districtCode: varchar("district_code", { length: 24 }),
    serviceFieldCode: varchar("service_field_code", { length: 100 }),
    contractAmount: decimal("contract_amount", { precision: 14, scale: 2 }),
    effectiveReceivable: decimal("effective_receivable", { precision: 14, scale: 2 }),
    purpose: text("purpose"),
    status: varchar("status", { length: 32 }),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.districtCode],
      foreignColumns: [administrativeRegions.code],
      name: "hq_project_district_fk",
    }),
  ],
)
/** 总部成员可参与多个项目，独立于合同包有效归属。 */
export const headquartersProjectMembers = mysqlTable(
  "headquarters_project_members",
  {
    projectId: int("project_id", { unsigned: true }).notNull(),
    userId: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    role: mysqlEnum("role", ["MEMBER", "SUPERVISOR"]).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_members_project_fk",
    }),
    primaryKey({ columns: [t.projectId, t.userId], name: "hq_project_member_pk" }),
    index("hq_members_user").on(t.userId),
  ],
)
/** 每项目每维度的标签值唯一，字典来源于现有机构配置。 */
export const headquartersProjectTags = mysqlTable(
  "headquarters_project_tags",
  {
    projectId: int("project_id", { unsigned: true }).notNull(),
    kind: mysqlEnum("kind", ["OBJECT", "BRAND"]).notNull(),
    code: varchar("code", { length: 100 }).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_tags_project_fk",
    }),
    primaryKey({ columns: [t.projectId, t.kind, t.code], name: "hq_project_tag_pk" }),
  ],
)
/** 单个项目的实施计划及已确认基线；后续修订不得直接覆盖。 */
export const headquartersProjectPlans = mysqlTable(
  "headquarters_project_plans",
  {
    projectId: int("project_id", { unsigned: true }).primaryKey(),
    summary: text("summary").notNull(),
    milestones: json("milestones").$type<Array<{ title: string; dueDate: string }>>().notNull(),
    confirmedAt: datetime("confirmed_at", { mode: "date", fsp: 3 }),
    confirmedBy: int("confirmed_by", { unsigned: true }).references(() => users.id),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_plan_project_fk",
    }),
  ],
)
