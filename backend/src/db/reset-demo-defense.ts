import { resolve } from "node:path"
import { rm } from "node:fs/promises"
import mysql from "mysql2/promise"
import { env } from "@/utils/env"

const database = "swms"
const root = resolve("storage")
const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, NODE_ENV } = process.env
if (
  DB_NAME !== database ||
  !["127.0.0.1", "localhost", "::1"].includes(DB_HOST ?? "") ||
  Number(DB_PORT) !== 3306 ||
  !["development", "test"].includes(NODE_ENV ?? "development")
) {
  throw new Error(`仅允许本机 3306 的 ${database} 开发/答辩库重新初始化`)
}
if (
  !process.env.DEMO_DATA_ADMIN_PASSWORD ||
  !process.env.DEMO_DATA_PASSWORD ||
  !process.env.JWT_SECRET
) {
  throw new Error("请在本地 .env 配置虚构账号密码与 JWT_SECRET")
}
const dirs = {
  UPLOAD_DIR: resolve(root, "contracts"),
  EXECUTION_UPLOAD_DIR: resolve(root, "execution"),
  HEADQUARTERS_UPLOAD_DIR: resolve(root, "headquarters"),
  KNOWLEDGE_UPLOAD_DIR: resolve(root, "knowledge"),
}
if (
  resolve(env.uploadDir) !== dirs.UPLOAD_DIR ||
  resolve(env.executionUploadDir) !== dirs.EXECUTION_UPLOAD_DIR ||
  resolve(env.headquartersUploadDir) !== dirs.HEADQUARTERS_UPLOAD_DIR ||
  resolve(env.knowledgeUploadDir) !== dirs.KNOWLEDGE_UPLOAD_DIR
)
  throw new Error("重置仅处理本项目 storage 内四类附件，请使用默认附件目录")

const connection = await mysql.createConnection({
  host: DB_HOST,
  port: 3306,
  user: DB_USER,
  password: DB_PASSWORD,
})
try {
  await connection.query("DROP DATABASE IF EXISTS ??", [database])
  await connection.query("CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci", [
    database,
  ])
} finally {
  await connection.end()
}
for (const name of [
  "contracts",
  "execution",
  "headquarters",
  "knowledge",
  "integration-contracts",
  "integration-execution",
]) {
  await rm(resolve(root, name), { recursive: true, force: true })
}
for (const name of ["summary.json", "accounts.json"]) {
  await rm(resolve(root, name), { force: true })
}

const environment = { ...process.env, ...dirs, NODE_ENV: "test" }
for (const args of [
  ["--bun", "run", "db:migrate"],
  ["run", "db:seed:demo:defense", `--database=${database}`, "--apply"],
]) {
  const child = Bun.spawn([process.execPath, ...args], {
    env: environment,
    stdout: "inherit",
    stderr: "inherit",
  })
  const code = await child.exited
  if (code !== 0) process.exit(code)
}
console.log(`本地答辩数据已重新初始化：${database}`)
