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
  index,
  json,
} from "drizzle-orm/mysql-core"
import { users } from "../identity"
import { headquartersProjects } from "./project"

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
