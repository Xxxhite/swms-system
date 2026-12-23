import { datetime, int } from "drizzle-orm/mysql-core"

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
