import assert from "node:assert/strict"
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { basename, dirname, isAbsolute, resolve } from "node:path"
import { homedir, tmpdir } from "node:os"
import { getTableName } from "drizzle-orm"
import { createHash } from "node:crypto"
import * as tables from "./schema"
import { readMigrationFiles } from "drizzle-orm/migrator"
import type { RowDataPacket } from "mysql2/promise"
import { db, pool } from "./index"
import { assertDemoTarget, demoResetTables, rebuildDemoData } from "./demo-data"
import {
  configureDefenseFixtures,
  seedHeadquarters,
  seedKnowledge,
  seedServiceTasks,
  seedResources,
  seedManualHistory,
} from "./demo-defense-data"
import { env } from "@/utils/env"

const args = process.argv.slice(2)
const target = args.find((arg) => arg.startsWith("--database="))?.slice(11)
const apply = args.includes("--apply")
let stage = "target"

async function verifyTarget() {
  assert.ok(target && /^swms_test_defense_[a-z0-9_]+$/.test(target))
  assert.equal(process.env.NODE_ENV, "test", "仅允许 NODE_ENV=test")
  assert.equal(target, process.env.DB_NAME)
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(process.env.DB_HOST ?? ""))
  assert.equal(process.env.DEMO_DELEGATION_DATABASE, target, "演示库名须显式一致")
  assert.ok(args.every((arg) => arg === "--apply" || arg.startsWith("--database=")))
  assert.equal(args.filter((arg) => arg.startsWith("--database=")).length, 1)
  const root = process.env.DEMO_DATA_ROOT
  assert.ok(root && isAbsolute(root), "请显式指定独立演示资料目录")
  assert.ok(
    [resolve(tmpdir()), resolve(homedir())].includes(dirname(resolve(root))),
    "仅允许系统临时目录或用户目录下明确指定的独立资料目录",
  )
  assert.ok(/^swms-defense-[a-z0-9-]+$/i.test(basename(root)))
  const rootStat = await lstat(root).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e
    return null
  })
  assert.ok(!rootStat || (rootStat.isDirectory() && !rootStat.isSymbolicLink()))
  assert.ok(
    !rootStat ||
      (await readdir(root)).every((name) =>
        ["contracts", "execution", "headquarters", "knowledge"].includes(name),
      ),
    "目录含已有其他内容，拒绝覆盖",
  )
  for (const [dir, label] of [
    [env.uploadDir, "contracts"],
    [env.executionUploadDir, "execution"],
    [env.headquartersUploadDir, "headquarters"],
    [env.knowledgeUploadDir, "knowledge"],
  ] as const) {
    assert.equal(resolve(dir), resolve(root, label), "四类附件须明确隔离")
    const stat = await lstat(dir).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e
      return null
    })
    assert.ok(!stat || (stat.isDirectory() && !stat.isSymbolicLink()))
    assert.ok(!stat || (await readdir(dir)).length === 0, "附件目录非空，拒绝覆盖")
  }

  const [actual] = await pool.query<RowDataPacket[]>("SELECT DATABASE() AS name")
  const [tables] = await pool.query<RowDataPacket[]>("SHOW TABLES")
  assertDemoTarget({
    host: process.env.DB_HOST,
    database: target,
    actualDatabase: actual[0]!.name as string,
    confirmedDatabase: target,
    nodeEnv: env.nodeEnv,
    reset: true,
    tables: tables.map((row) => String(Object.values(row)[0])),
  })
  stage = "migration-check"
  const expected = readMigrationFiles({ migrationsFolder: "./drizzle" })
  const [applied] = await pool.query<RowDataPacket[]>(
    "SELECT hash, created_at FROM __drizzle_migrations",
  )
  assert.equal(applied.length, expected.length)
  assert.ok(
    expected.every(
      (entry) =>
        applied.filter(
          (row) => Number(row.created_at) === entry.folderMillis && row.hash === entry.hash,
        ).length === 1,
    ),
    "数据库迁移记录与源码不一致",
  )

  // Only a newly migrated, empty schema is accepted. Never clear an existing fixture or daily store.
  stage = "empty-check"
  for (const table of demoResetTables) {
    const name = getTableName(table)
    const [rows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM ??", [name])
    assert.equal(Number(rows[0]!.n), 0, "目标库非空：" + name)
  }
  return root
}

async function verifyAttachments() {
  const contracts = await db.select().from(tables.contractFiles)
  const execution = await db.select().from(tables.executionEvidence)
  const headquarters = await db.select().from(tables.headquartersMaterialFiles)
  const knowledge = await db.select().from(tables.knowledgeVersions)
  const verify = async (
    dir: string,
    row: { storageKey: string; size: number; sha256?: string },
  ) => {
    assert.match(row.storageKey, /^[a-zA-Z0-9_-]+$/)
    const path = resolve(dir, row.storageKey)
    assert.equal(dirname(path), resolve(dir))
    const file = await lstat(path)
    assert.ok(file.isFile() && !file.isSymbolicLink())
    const bytes = await readFile(path)
    assert.equal(bytes.length, row.size)
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-")
    if (row.sha256) assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha256)
    return bytes.length
  }
  const sizes = await Promise.all([
    ...contracts.map((row) => verify(env.uploadDir, row)),
    ...execution.map((row) => verify(env.executionUploadDir, row)),
    ...headquarters.map((row) => verify(env.headquartersUploadDir, row)),
    ...knowledge.flatMap((row) =>
      row.storageKey && row.fileSize
        ? [verify(env.knowledgeUploadDir, { storageKey: row.storageKey, size: row.fileSize })]
        : [],
    ),
  ])
  return {
    contracts: contracts.length,
    execution: execution.length,
    headquarters: headquarters.length,
    knowledge: knowledge.filter((row) => row.storageKey).length,
    files: sizes.length,
    bytes: sizes.reduce((n, v) => n + v, 0),
  }
}

try {
  const root = await verifyTarget()
  console.log(JSON.stringify({ database: target, mode: apply ? "apply" : "preview", fresh: true }))
  if (apply) {
    const adminPassword = process.env.DEMO_DATA_ADMIN_PASSWORD
    const demoPassword = process.env.DEMO_DATA_PASSWORD
    assert.ok(
      adminPassword && demoPassword && process.env.JWT_SECRET,
      "请显式配置虚构账号密码及JWT_SECRET",
    )
    await mkdir(root, { recursive: true })
    stage = "base"
    const base = await rebuildDemoData(db, {
      adminPassword,
      demoPassword,
      uploadDir: env.uploadDir,
      freshOnly: true,
    })
    stage = "grants"
    const fixture = await configureDefenseFixtures(adminPassword, demoPassword)
    stage = "resources"
    const resources = await seedResources(fixture)
    stage = "headquarters"
    const headquarters = await seedHeadquarters(fixture)
    stage = "knowledge"
    const knowledge = await seedKnowledge(fixture)
    stage = "service"
    const service = await seedServiceTasks(fixture)
    stage = "manual-history"
    const manualHistory = await seedManualHistory(fixture)
    stage = "attachments"
    const attachments = await verifyAttachments()
    stage = "summary"
    const counts: Record<string, number> = {}
    for (const table of demoResetTables) {
      const name = getTableName(table)
      const [rows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM ??", [name])
      counts[name] = Number(rows[0]!.n)
    }
    const summary = {
      database: target,
      createdAt: new Date().toISOString(),
      counts,
      attachments,
      headquarters,
      knowledge,
      service,
      resources,
      manualHistory,
    }
    await writeFile(resolve(root, "summary.json"), JSON.stringify(summary, null, 2), { flag: "wx" })
    await writeFile(resolve(root, "accounts.json"), JSON.stringify(base.accounts, null, 2), {
      flag: "wx",
    })
    console.log(JSON.stringify(summary))
  }
} catch (error) {
  console.error(
    JSON.stringify({
      database: target,
      stage,
      reason: error instanceof Error ? error.message : "初始化失败",
      recovery: "不自动删除或重试部分数据；请核对后使用另一个新虚构库重新构建",
    }),
  )
  process.exitCode = 1
} finally {
  await pool.end()
}
