import { count } from "drizzle-orm"
import { db, pool } from "../../index"
import * as schema from "../../schema"
import { env } from "@/utils/env"
import { seedBaseDemo } from "./base"
import { configureDefenseFixtures } from "./context"
import { seedResources } from "./resources"
import { seedHeadquarters } from "./headquarters"
import { seedKnowledge } from "./knowledge"
import { seedServiceTasks } from "./service"
import { seedManualHistory } from "./manual-history"
import { verifyAttachments } from "./verify"

const target = process.argv.find((arg) => arg.startsWith("--database="))?.slice(11)
try {
  if (
    !target ||
    target !== process.env.DB_NAME ||
    target !== "swms" ||
    !["127.0.0.1", "localhost", "::1"].includes(process.env.DB_HOST ?? "") ||
    Number(process.env.DB_PORT) !== 3306
  )
    throw new Error("仅允许明确指定、已迁移的回环 3306/swms 虚构库")
  if (!env.jwtSecret) throw new Error("请配置 JWT_SECRET")
  const [users] = await db.select({ total: count() }).from(schema.users)
  if (users!.total !== 0) throw new Error("虚构数据初始化要求空库；本地请执行 db:reset:defense")
  await seedBaseDemo(db, env.uploadDir)
  console.log("人员、合同与基础服务记录已初始化")
  const fixture = await configureDefenseFixtures()
  await seedResources(fixture)
  await seedHeadquarters(fixture)
  await seedKnowledge(fixture)
  await seedServiceTasks(fixture)
  await seedManualHistory(fixture)
  const attachments = await verifyAttachments()
  console.log(`完整虚构数据已初始化：${target}，${attachments.files} 份附件`)
} finally {
  await pool.end()
}
