import {
  datetime,
  decimal,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  varchar,
  uniqueIndex,
  index,
} from "drizzle-orm/mysql-core"
import { organizations } from "../identity"
import { businessTimestamps } from "../shared"
import { projects } from "./project"

/** 项目指标表：同名指标依项目及统计口径独立管理。 */
export const projectIndicators = mysqlTable(
  "contract_indicators",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => projects.id),
    name: varchar("name", { length: 150 }).notNull(),
    category: varchar("category", { length: 50 }),
    unit: varchar("unit", { length: 20 }).notNull(),
    definition: text("definition").notNull(),
    targetValue: decimal("target_value", { precision: 12, scale: 2 }).notNull(),
    status: mysqlEnum("status", ["DRAFT", "ACTIVE"]).notNull().default("DRAFT"),
    deletedAt: datetime("deleted_at", { mode: "date", fsp: 3 }),
    ...businessTimestamps(),
  },
  (t) => [index("indicator_project").on(t.projectId)],
)
/** 团队指标目标表：指标启用前核对团队目标之和，已有月报的分配保留。 */
export const teamIndicatorTargets = mysqlTable(
  "contract_targets",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    indicatorId: int("indicator_id", { unsigned: true })
      .notNull()
      .references(() => projectIndicators.id),
    teamId: int("team_id", { unsigned: true })
      .notNull()
      .references(() => organizations.id),
    targetValue: decimal("target_value", { precision: 12, scale: 2 }).notNull(),
    ...businessTimestamps(),
  },
  (t) => [uniqueIndex("indicator_team_unique").on(t.indicatorId, t.teamId)],
)
