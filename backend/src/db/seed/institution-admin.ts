import { db, pool } from "../index"
import { reconcileInstitutionAdmin } from "@/modules/identity/identity.seed.repository"
import type { RowDataPacket } from "mysql2"

try {
  const args = process.argv.slice(2)
  if (
    args.filter((arg) => arg.startsWith("--database=")).length !== 1 ||
    args.filter((arg) => arg === "--apply").length > 1 ||
    args.some((arg) => arg !== "--apply" && !arg.startsWith("--database="))
  )
    throw new Error("用法：--database=NAME [--apply]")
  const target = args.find((arg) => arg.startsWith("--database="))?.slice(11)
  const [rows] = await pool.query<RowDataPacket[]>("SELECT DATABASE() AS name")
  if (!target || target !== process.env.DB_NAME || target !== rows[0]?.name)
    throw new Error("请明确指定实际数据库 --database=NAME")
  console.log(
    JSON.stringify(await reconcileInstitutionAdmin(db, args.includes("--apply")), null, 2),
  )
} finally {
  await pool.end()
}
