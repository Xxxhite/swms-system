import {
  foreignKey,
  date,
  datetime,
  decimal,
  int,
  mysqlEnum,
  mysqlTable,
  varchar,
  uniqueIndex,
  index,
  char,
} from "drizzle-orm/mysql-core"
import { users } from "../identity"
import { businessTimestamps } from "../shared"
import { teamIndicatorTargets } from "./indicators"

/** 按次服务档案：同日同指标可多次记录，仅审批生效的完成量参与累计；旧月报保留原月份。 */
export const monthlyReports = mysqlTable(
  "service_records",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    indicatorId: int("indicator_id", { unsigned: true }).notNull(),
    teamId: int("team_id", { unsigned: true }).notNull(),
    serviceDate: date("service_date", { mode: "string" }),
    requestKey: varchar("request_key", { length: 64 }),
    legacyReportId: int("legacy_report_id", { unsigned: true }).unique(),
    month: char("month", { length: 7 }).notNull(),
    actualValue: decimal("actual_value", { precision: 12, scale: 2 }).notNull(),
    note: varchar("note", { length: 1000 }),
    status: mysqlEnum("status", ["DRAFT", "IN_REVIEW", "REJECTED", "SUBMITTED", "VOID"])
      .notNull()
      .default("DRAFT"),
    createdBy: int("created_by", { unsigned: true })
      .notNull()
      .references(() => users.id),
    submittedBy: int("submitted_by", { unsigned: true }).references(() => users.id),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [
    uniqueIndex("service_request_unique").on(t.createdBy, t.requestKey),
    foreignKey({
      name: "service_record_target_fk",
      columns: [t.indicatorId, t.teamId],
      foreignColumns: [teamIndicatorTargets.indicatorId, teamIndicatorTargets.teamId],
    }),
    index("monthly_aggregate").on(t.indicatorId, t.teamId, t.status, t.month),
  ],
)
