import { basename, resolve } from "node:path"
import { rm } from "node:fs/promises"
import mysql from "mysql2/promise"
import { env } from "@/utils/env"

const database = "swms"
const root = resolve("storage")
const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = process.env
if (
  DB_NAME !== database ||
  !["127.0.0.1", "localhost", "::1"].includes(DB_HOST ?? "") ||
  Number(DB_PORT) !== 3306
) {
  throw new Error(`仅允许本机 3306 的 ${database} 开发/答辩库重新初始化`)
}
if (!process.env.JWT_SECRET) throw new Error("请配置 JWT_SECRET")
const dirs = {
  contracts: resolve(env.uploadDir),
  execution: resolve(env.executionUploadDir),
  headquarters: resolve(env.headquartersUploadDir),
  knowledge: resolve(env.knowledgeUploadDir),
}
// 附件目录来自当前项目配置，本机与服务器使用同一重置流程。
for (const [name, dir] of Object.entries(dirs)) {
  if (basename(dir) !== name) throw new Error(`附件目录名称应为 ${name}: ${dir}`)
}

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
for (const dir of Object.values(dirs)) await rm(dir, { recursive: true, force: true })
for (const name of ["integration-contracts", "integration-execution"])
  await rm(resolve(root, name), { recursive: true, force: true })
for (const name of ["summary.json", "accounts.json"]) {
  await rm(resolve(root, name), { force: true })
}

for (const args of [
  ["--bun", "run", "db:migrate"],
  ["run", "db:seed:demo", `--database=${database}`],
]) {
  const child = Bun.spawn([process.execPath, ...args], {
    env: process.env,
    stdout: "inherit",
    stderr: "inherit",
  })
  const code = await child.exited
  if (code !== 0) process.exit(code)
}
console.log(`本地答辩数据已重新初始化：${database}`)
