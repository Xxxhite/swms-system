import { regionColumns, administrativeRegions } from "./region"
import {
  foreignKey,
  boolean,
  date,
  double,
  datetime,
  decimal,
  int,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  varchar,
  uniqueIndex,
  index,
  json,
} from "drizzle-orm/mysql-core"
import { organizations, users } from "./identity"
import { resources } from "./resource"

/** 业务表通用创建、更新时间及乐观版本。每次调用生成独立列对象。 */
export const businessTimestamps = () => ({
  createdAt: datetime("created_at", { mode: "date", fsp: 3 })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
  version: int("version", { unsigned: true }).notNull().default(1),
})
/** 合同包项目主表：总部与基金另表保存，删除后保留编码和历史。 */
export const projects = mysqlTable(
  "contract_projects",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    code: varchar("code", { length: 32 }).notNull().unique(),
    name: varchar("name", { length: 150 }).notNull(),
    category: mysqlEnum("category", ["CONTRACT_PACKAGE"]).notNull().default("CONTRACT_PACKAGE"),
    ownerOrgId: int("owner_org_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    directorId: int("director_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    seniorDirectorId: int("senior_director_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    supervisorId: int("supervisor_id", { unsigned: true }).references(() => users.id),
    subFieldCodes: json("sub_field_codes")
      .$type<string[]>()
      .notNull()
      .$defaultFn(() => []),
    brandCodes: json("brand_codes")
      .$type<string[]>()
      .notNull()
      .$defaultFn(() => []),
    serviceFieldCode: varchar("service_field_code", { length: 100 }).notNull(),
    status: mysqlEnum("status", ["DRAFT", "ACTIVE"]).notNull().default("DRAFT"),
    createdBy: int("created_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    deletedAt: datetime("deleted_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [index("projects_owner_status").on(t.ownerOrgId, t.status)],
)
/** 项目合同表：一项目一份合同，日期为业务自然日期，金额使用精确小数。 */
export const projectContracts = mysqlTable("contract_contracts", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  projectId: int("project_id", { unsigned: true })
    .notNull()
    .unique()
    .references(() => projects.id),
  contractNo: varchar("contract_no", { length: 100 }),
  resourceId: int("resource_id", { unsigned: true }).references(() => resources.id),
  partnerContactSnapshot: json("partner_contact_snapshot").$type<{
    name: string
    position: string
    phone: string
    email: string
  } | null>(),
  partnerName: varchar("partner_name", { length: 150 }).notNull(),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  ...regionColumns(),
  serviceArea: varchar("service_area", { length: 100 }).notNull(),
  note: text("note"),
  ...businessTimestamps(),
})
/** 服务点表：项目下的服务位置，填报数量不按服务点重复拆分。 */
export const projectServicePoints = mysqlTable(
  "contract_service_points",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => projects.id),
    name: varchar("name", { length: 100 }).notNull(),
    ...regionColumns(false),
    address: varchar("address", { length: 255 }),
    latitude: double("latitude"),
    longitude: double("longitude"),
    radius: int("radius", { unsigned: true }),
    note: varchar("note", { length: 1000 }),
    deletedAt: datetime("deleted_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.regionCode],
      foreignColumns: [administrativeRegions.code],
      name: "service_point_region_fk",
    }),
  ],
)
/** 项目服务团队表：保存团队及填报责任，历史引用存在时禁止移除。 */
export const projectTeams = mysqlTable(
  "contract_teams",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => projects.id),
    teamId: int("team_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    reporterId: int("reporter_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    ...businessTimestamps(),
  },
  (t) => [
    uniqueIndex("project_team_unique").on(t.projectId, t.teamId),
    index("project_team_reverse").on(t.teamId, t.projectId),
  ],
)

/** 总部与基金项目只保留独立存储，本阶段不开放业务维护接口。 */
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
/** 成员有效归属按人员校验；历史关系保留，团队可服务于多个不同时段项目。 */
export const projectMemberships = mysqlTable(
  "contract_memberships",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => projects.id),
    teamId: int("team_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    userId: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    ...businessTimestamps(),
  },
  (t) => [
    index("membership_user_dates").on(t.userId, t.startDate, t.endDate),
    uniqueIndex("membership_project_user").on(t.projectId, t.userId),
  ],
)

/** 总部执行期变更：申请时固定原值、拟值和当前版本，批准才事务内切换。 */
export type HeadquartersAllocationRow = { id: number; amount: string }

export type HeadquartersChangeValues =
  | { kind: "AMOUNT"; amount: string; rows: HeadquartersAllocationRow[] }
  | { kind: "PERIOD"; startDate: string; endDate: string }
  | {
      kind: "TARGET"
      metricId: number
      metricName: string
      targetKind: "QUANTITATIVE" | "QUALITATIVE"
      quantity: string | null
      criterion: string | null
    }

export const headquartersProjectChanges = mysqlTable(
  "hq_project_changes",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    applicantId: int("applicant_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    reviewerId: int("reviewer_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    baseVersion: int("base_version", { unsigned: true }).notNull(),
    resultingVersion: int("resulting_version", { unsigned: true }),
    before: json("before_values").$type<HeadquartersChangeValues>().notNull(),
    after: json("after_values").$type<HeadquartersChangeValues>().notNull(),
    reason: varchar("reason", { length: 500 }).notNull(),
    status: mysqlEnum("status", ["PENDING", "APPROVED", "RETURNED"]).notNull().default("PENDING"),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 }).notNull(),
    decidedAt: datetime("decided_at", { mode: "date", fsp: 3 }),
    reviewReason: varchar("review_reason", { length: 500 }),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_change_project_fk",
    }),
    index("hq_change_project_status_idx").on(t.projectId, t.status, t.id),
    index("hq_change_reviewer_status_idx").on(t.reviewerId, t.status, t.id),
  ],
)

/** 明确结项申请和验收记录不改合同应收，金额/执行差异随提交保留。 */
export const headquartersClosures = mysqlTable(
  "hq_closures",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    applicantId: int("applicant_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    reviewerId: int("reviewer_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    baseVersion: int("base_version", { unsigned: true }).notNull(),
    report: text("report").notNull(),
    actualDate: date("actual_date", { mode: "string" }).notNull(),
    actualAmount: decimal("actual_amount", { precision: 14, scale: 2 }).notNull(),
    baselineAmount: decimal("baseline_amount", { precision: 14, scale: 2 }),
    differenceReason: varchar("difference_reason", { length: 1000 }),
    shortfallReason: varchar("shortfall_reason", { length: 1000 }),
    snapshot: json("snapshot")
      .$type<{
        serviceStart: string | null
        serviceEnd: string | null
        allocation?: { before: HeadquartersAllocationRow[]; after: HeadquartersAllocationRow[] }
        shortfalls: {
          metricId: number
          name: string
          unit: string
          quantity: string
          target: string
        }[]
      }>()
      .notNull(),
    status: mysqlEnum("status", ["PENDING", "APPROVED", "RETURNED"]).notNull().default("PENDING"),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 }).notNull(),
    decidedAt: datetime("decided_at", { mode: "date", fsp: 3 }),
    reviewReason: varchar("review_reason", { length: 500 }),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_closure_project_fk",
    }),
    index("hq_closure_project_idx").on(t.projectId, t.id),
    index("hq_closure_reviewer_idx").on(t.reviewerId, t.status, t.id),
  ],
)

/** 终止独立审批，只结束执行，不覆盖结项记录或合同应收。 */
export const headquartersTerminations = mysqlTable(
  "hq_terminations",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    applicantId: int("applicant_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    reviewerId: int("reviewer_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    baselineVersion: int("baseline_version", { unsigned: true }).notNull(),
    reason: varchar("reason", { length: 1000 }).notNull(),
    status: mysqlEnum("status", ["PENDING", "APPROVED", "RETURNED"]).notNull().default("PENDING"),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 }).notNull(),
    decidedAt: datetime("decided_at", { mode: "date", fsp: 3 }),
    reviewReason: varchar("review_reason", { length: 500 }),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_terminate_project_fk",
    }),
    index("hq_terminate_project_idx").on(t.projectId, t.id),
    index("hq_terminate_reviewer_idx").on(t.reviewerId, t.status, t.id),
  ],
)

/** 总部应收计划期次。回款流水和结项调差独立记录，不以项目阶段推断已收。 */
export const headquartersInstallments = mysqlTable(
  "hq_installments",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    name: varchar("name", { length: 150 }).notNull(),
    amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    dueDateSetBy: int("due_date_set_by", { unsigned: true }).references(() => users.id),
    dueDateSetAt: datetime("due_date_set_at", { mode: "date", fsp: 3 }),
    condition: varchar("payment_condition", { length: 500 }),
    isTail: boolean("is_tail").notNull().default(false),
    position: int("position", { unsigned: true }).notNull(),
    active: boolean("active").notNull().default(true),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_installment_project_fk",
    }),
    index("hq_installment_project_idx").on(t.projectId, t.active, t.position),
  ],
)

export const headquartersReceipts = mysqlTable(
  "hq_receipts",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    installmentId: int("installment_id", { unsigned: true }).notNull(),
    amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
    receivedDate: date("received_date", { mode: "string" }).notNull(),
    recordedBy: int("recorded_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    requestKey: varchar("request_key", { length: 64 }).notNull(),
    status: mysqlEnum("status", ["EFFECTIVE", "PENDING", "RETURNED", "SUPERSEDED"]).notNull(),
    replacesId: int("replaces_id", { unsigned: true }),
    reason: varchar("reason", { length: 500 }),
    reviewerId: int("reviewer_id", { unsigned: true }).references(() => users.id),
    reviewComment: varchar("review_comment", { length: 500 }),
    reviewedAt: datetime("reviewed_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.installmentId],
      foreignColumns: [headquartersInstallments.id],
      name: "hq_receipts_installment_fk",
    }),
    foreignKey({
      columns: [t.replacesId],
      foreignColumns: [t.id],
      name: "hq_receipts_replaces_fk",
    }),
    uniqueIndex("hq_receipts_request_uq").on(t.recordedBy, t.requestKey),
    index("hq_receipts_installment_idx").on(t.installmentId, t.status),
    index("hq_receipts_replaces_idx").on(t.replacesId, t.status),
    index("hq_receipts_review_idx").on(t.reviewerId, t.status),
  ],
)

/** 总部跟进不复用合同包外键，避免两套业务 ID 重合。 */
export const headquartersFollowups = mysqlTable(
  "hq_followups",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => headquartersProjects.id),
    sourceKind: mysqlEnum("source_kind", ["OUTCOME", "RECEIVABLE"]).notNull(),
    sourceId: int("source_id", { unsigned: true }).notNull(),
    title: varchar("title", { length: 150 }).notNull(),
    notes: varchar("notes", { length: 2000 }).notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    ownerId: int("owner_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    createdBy: int("created_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    requestKey: varchar("request_key", { length: 64 }).notNull(),
    result: varchar("result", { length: 2000 }),
    completedBy: int("completed_by", { unsigned: true }).references(() => users.id),
    completedAt: datetime("completed_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [
    index("hq_followups_scope_due").on(t.projectId, t.ownerId, t.completedAt, t.dueDate),
    uniqueIndex("hq_followups_request_uq").on(t.createdBy, t.requestKey),
  ],
)
