import { datetime, index, int, mysqlTable, uniqueIndex, varchar } from "drizzle-orm/mysql-core"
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
