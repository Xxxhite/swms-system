import {
  foreignKey,
  boolean,
  date,
  datetime,
  decimal,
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
