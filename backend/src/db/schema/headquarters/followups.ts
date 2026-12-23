import {
  date,
  datetime,
  int,
  mysqlEnum,
  mysqlTable,
  varchar,
  uniqueIndex,
  index,
} from "drizzle-orm/mysql-core"
import { users } from "../identity"
import { businessTimestamps } from "../shared"
import { headquartersProjects } from "./project"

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
