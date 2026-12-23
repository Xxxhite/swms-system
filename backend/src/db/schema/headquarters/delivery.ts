import {
  foreignKey,
  date,
  datetime,
  decimal,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  varchar,
  uniqueIndex,
  index,
  json,
  check,
} from "drizzle-orm/mysql-core"
import { sql } from "drizzle-orm"
import { users } from "../identity"
import { businessTimestamps } from "../shared"
import { headquartersProjects } from "./project"

/** 总部标准口径与合同包指标相互独立，正式条目须经机构确认。 */
export const headquartersMetricStandards = mysqlTable("hq_metric_standards", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 150 }).notNull(),
  unit: varchar("unit", { length: 20 }).notNull(),
  definition: text("definition").notNull(),
})

export const headquartersProjectMetrics = mysqlTable(
  "hq_project_metrics",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true }).notNull(),
    name: varchar("name", { length: 150 }).notNull(),
    unit: varchar("unit", { length: 20 }).notNull(),
    definition: text("definition").notNull(),
    standardId: int("standard_id", { unsigned: true }).references(
      () => headquartersMetricStandards.id,
    ),
  },
  (t) => [
    index("hq_metric_project_idx").on(t.projectId),
    foreignKey({
      columns: [t.projectId],
      foreignColumns: [headquartersProjects.id],
      name: "hq_metric_project_fk",
    }),
  ],
)

/** 筹备目标只关联原项目指标，不按标准口径或名称共享。 */
export const headquartersMetricTargets = mysqlTable(
  "hq_metric_targets",
  {
    metricId: int("metric_id", { unsigned: true }).primaryKey(),
    kind: mysqlEnum("kind", ["QUANTITATIVE", "QUALITATIVE"]).notNull(),
    quantity: decimal("quantity", { precision: 12, scale: 2 }),
    criterion: text("criterion"),
  },
  (t) => [
    foreignKey({
      columns: [t.metricId],
      foreignColumns: [headquartersProjectMetrics.id],
      name: "hq_target_metric_fk",
    }),
    check(
      "hq_target_variant_ck",
      sql`
      (${t.kind} = 'QUANTITATIVE' and ${t.quantity} is not null and ${t.quantity} > 0 and ${t.criterion} is null)
      or (${t.kind} = 'QUALITATIVE' and ${t.quantity} is null and ${t.criterion} is not null and char_length(trim(${t.criterion})) > 0)
    `,
    ),
  ],
)

export const headquartersOutcomes = mysqlTable(
  "hq_outcomes",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    metricId: int("metric_id", { unsigned: true }).notNull(),
    createdBy: int("created_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    serviceDate: date("service_date", { mode: "string" }).notNull(),
    sourceDescription: varchar("source_description", { length: 500 }).notNull(),
    sourceKey: varchar("source_key", { length: 64 }),
    replacesId: int("replaces_id", { unsigned: true }),
    correctionReason: varchar("correction_reason", { length: 500 }),
    quantity: decimal("quantity", { precision: 12, scale: 2 }),
    description: text("description"),
    requestKey: varchar("request_key", { length: 64 }).notNull(),
    status: varchar("status", { length: 32 }).notNull().default("DRAFT"),
    ...businessTimestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.metricId],
      foreignColumns: [headquartersProjectMetrics.id],
      name: "hq_outcome_metric_fk",
    }),
    foreignKey({ columns: [t.replacesId], foreignColumns: [t.id], name: "hq_outcome_replaces_fk" }),
    uniqueIndex("hq_outcome_replaces_uq").on(t.replacesId),
    uniqueIndex("hq_outcome_metric_source_uq").on(t.metricId, t.sourceKey),
    uniqueIndex("hq_outcome_request_uq").on(t.createdBy, t.requestKey),
    index("hq_outcome_owner_id_idx").on(t.createdBy, t.id),
    check(
      "hq_outcome_variant_ck",
      sql`
      (${t.quantity} is not null and ${t.quantity} >= 0 and ${t.description} is null)
      or (${t.quantity} is null and ${t.description} is not null and char_length(trim(${t.description})) > 0)
    `,
    ),
  ],
)

/** 每次提交保存不可变内容快照；退回后开启新轮次，不覆盖原提交。 */
export const headquartersOutcomeReviews = mysqlTable(
  "hq_outcome_reviews",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    outcomeId: int("outcome_id", { unsigned: true }).notNull(),
    round: int("round", { unsigned: true }).notNull(),
    reviewerId: int("reviewer_id", { unsigned: true })
      .notNull()
      .references(() => users.id),
    snapshot: json("snapshot")
      .$type<{
        metricName: string
        unit: string
        serviceDate: string
        sourceDescription: string
        correctionReason?: string | null
        sourceKey?: string | null
        replacesId?: number | null
        quantity: string | null
        description: string | null
      }>()
      .notNull(),
    status: mysqlEnum("status", ["PENDING", "CONFIRMED", "RETURNED"]).notNull().default("PENDING"),
    reason: varchar("reason", { length: 500 }),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 }).notNull(),
    decidedAt: datetime("decided_at", { mode: "date", fsp: 3 }),
  },
  (t) => [
    foreignKey({
      columns: [t.outcomeId],
      foreignColumns: [headquartersOutcomes.id],
      name: "hq_review_outcome_fk",
    }),
    uniqueIndex("hq_review_round_uq").on(t.outcomeId, t.round),
    index("hq_review_reviewer_idx").on(t.reviewerId, t.status, t.id),
  ],
)
