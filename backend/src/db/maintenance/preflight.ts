import { getTableName, getTableColumns, is, count } from "drizzle-orm"
import { MySqlTable } from "drizzle-orm/mysql-core"
import { readMigrationFiles } from "drizzle-orm/migrator"
import type { RowDataPacket } from "mysql2"
import { lstat } from "node:fs/promises"
import { basename, resolve } from "node:path"
import { db, pool } from "../index"
import * as schema from "../schema"
import { loadState } from "@/modules/identity/identity.repository"
import { actorFrom } from "@/modules/identity/identity.service"
import { HeadquartersService } from "@/modules/headquarters/project/headquarters.service"
import {
  headquartersPermissionEntries,
  headquartersViewPermission,
  headquartersScopePermission,
} from "@/modules/headquarters/shared/headquarters-permissions"
import {
  knowledgePermissions,
  knowledgeView,
  knowledgeDownload,
} from "@/modules/knowledge/knowledge-permissions"
import { env } from "@/utils/env"
import { knowledgeOrgIds } from "@/modules/knowledge/knowledge.authorization"

type Check = { check: string; status: "pass" | "fail" | "skip"; detail: unknown }
const checks: Check[] = []
const report = (check: string, status: Check["status"], detail: unknown) =>
  checks.push({ check, status, detail })

const args = process.argv.slice(2)
const database = args.find((arg) => arg.startsWith("--database="))?.slice(11)
const hqUsers = args.filter((arg) => arg.startsWith("--hq-user=")).map((arg) => arg.slice(10))

const knowledgeReaders = args
  .filter((arg) => arg.startsWith("--knowledge-reader="))
  .map((arg) => arg.slice(19))

async function main() {
  if (
    !database ||
    args.filter((arg) => arg.startsWith("--database=")).length !== 1 ||
    database !== process.env.DB_NAME ||
    args.some(
      (arg) =>
        !arg.startsWith("--database=") &&
        !arg.startsWith("--hq-user=") &&
        !arg.startsWith("--knowledge-reader="),
    ) ||
    [...hqUsers, ...knowledgeReaders].some((name) => !name)
  ) {
    report(
      "target",
      "fail",
      "明确指定 --database=<DB_NAME>，可重复指定 --hq-user=<虚构账号> 或 --knowledge-reader=<虚构账号>",
    )
    return
  }
  const [actual] = await pool.query<RowDataPacket[]>("select database() as db")
  if (actual[0]?.db !== database) {
    report("target", "fail", "实际连接数据库与指定目标不一致")
    return
  }
  report("target", "pass", "目标数据库匹配")
  const journal = (await Bun.file("./drizzle/meta/_journal.json").json()) as {
    entries: { tag: string }[]
  }
  const expected = readMigrationFiles({ migrationsFolder: "./drizzle" })
  const [tableRows] = await pool.query<RowDataPacket[]>(
    "select table_name as name from information_schema.tables where table_schema = database() and table_type = 'BASE TABLE'",
  )
  const existing = new Set(tableRows.map((row) => String(row.name)))
  const tables = Object.values(schema).filter((table) => is(table, MySqlTable)) as MySqlTable[]
  const expectedTables = tables.map(getTableName)
  const missingTables = [...new Set(expectedTables)].filter((name) => !existing.has(name))
  const [columnRows] = await pool.query<RowDataPacket[]>(
    "select table_name as table_name, column_name as column_name from information_schema.columns where table_schema = database()",
  )
  const actualColumns = new Set(columnRows.map((row) => `${row.table_name}.${row.column_name}`))
  const missingColumns = tables.flatMap((table) =>
    existing.has(getTableName(table))
      ? Object.values(getTableColumns(table))
          .map((column) => `${getTableName(table)}.${column.name}`)
          .filter((column) => !actualColumns.has(column))
      : [],
  )
  report("schema", missingTables.length || missingColumns.length ? "fail" : "pass", {
    expected: new Set(expectedTables).size,
    missingTables,
    missingColumns,
  })
  const [migrationRows] = existing.has("__drizzle_migrations")
    ? await pool.query<RowDataPacket[]>(
        "select hash, created_at from __drizzle_migrations order by created_at",
      )
    : [[] as RowDataPacket[]]
  const matched = expected.map((migration, i) => ({
    tag: journal.entries[i]?.tag,
    matches: migrationRows.filter(
      (row) => Number(row.created_at) === migration.folderMillis && row.hash === migration.hash,
    ).length,
  }))
  const missing = matched.filter((entry) => entry.matches !== 1).map((entry) => entry.tag)
  report(
    "migrations",
    missing.length || migrationRows.length !== expected.length ? "fail" : "pass",
    { expected: expected.length, actual: migrationRows.length, missingOrMismatched: missing },
  )
  if (
    missingTables.length ||
    missingColumns.length ||
    missing.length ||
    migrationRows.length !== expected.length
  ) {
    report("permissions", "skip", "结构尚未完整；先核对正式迁移")
    report("fixtures", "skip", "结构尚未完整")
    report("attachments", "skip", "结构尚未完整")
    return
  }
  const state = await loadState(db)
  for (const [check, entries] of [
    ["headquarters-catalog", headquartersPermissionEntries.map((entry) => entry.code)],
    [
      "knowledge-catalog",
      [...knowledgePermissions.map((entry) => entry.code), knowledgeView, knowledgeDownload],
    ],
  ] as const) {
    const absent = entries.filter(
      (code) => !state.permissions.some((permission) => permission.code === code),
    )
    report(check, absent.length ? "fail" : "pass", { expected: entries.length, absent })
  }
  const [hq] = await db.select({ total: count() }).from(schema.headquartersProjects)
  const [knowledge] = await db.select({ total: count() }).from(schema.knowledgeDocuments)
  const [projects] = await db.select({ total: count() }).from(schema.projects)
  report("fixture-counts", "skip", {
    users: state.users.length,
    contractProjects: projects?.total,
    headquartersProjects: hq?.total,
    knowledgeDocuments: knowledge?.total,
  })
  if (!hqUsers.length)
    report("headquarters-fixture", "skip", "未指定需验收的虚构账号；不代表总部可用")
  for (const username of hqUsers) {
    const user = state.users.find((item) => item.username === username)
    if (!user) {
      report("headquarters-fixture", "fail", { username, reason: "账号不存在" })
      continue
    }
    const actor = actorFrom(state, user)
    const permission = actor.profile.permissions.includes(headquartersViewPermission)
    const detail = {
      username,
      status: user.status,
      roles: actor.profile.roles,
      dataScope: actor.profile.dataScope,
      managedOrganizations: actor.profile.managedOrgIds.length,
      hasView: permission,
      hasAmount: actor.profile.permissions.includes("headquarters:project:amount"),
      hasExport: actor.profile.permissions.includes("analysis:report:export"),
      hasManagedScope: actor.profile.permissions.includes(headquartersScopePermission),
      visibleProjects: 0,
    }
    if (permission && user.status === "ACTIVE") {
      detail.visibleProjects = (
        await new HeadquartersService().list(actor, { page: 1, pageSize: 1 })
      ).total
    }
    report("headquarters-fixture", detail.visibleProjects ? "pass" : "fail", detail)
  }
  if (!knowledgeReaders.length)
    report("knowledge-fixture", "skip", "未指定虚构阅读账号；不代表已发布知识可下载")
  for (const username of knowledgeReaders) {
    const user = state.users.find((item) => item.username === username)
    if (!user) {
      report("knowledge-fixture", "fail", { username, reason: "账号不存在" })
      continue
    }
    const actor = actorFrom(state, user)
    const hasView = actor.profile.permissions.includes(knowledgeView)
    const hasDownload = actor.profile.permissions.includes(knowledgeDownload)
    const orgIds = knowledgeOrgIds(actor)
    let publishedFiles = 0
    if (user.status === "ACTIVE" && hasView && hasDownload && orgIds.length) {
      const [rows] = await pool.query<RowDataPacket[]>(
        "select count(*) as total from knowledge_documents d join organizations o on o.id=d.owner_org_id join knowledge_versions v on v.id=d.published_version_id where d.owner_org_id in (?) and o.status='ACTIVE' and d.archived_at is null and v.status='APPROVED' and v.storage_key is not null and v.file_name is not null and v.file_type is not null and exists (select 1 from knowledge_version_categories m join knowledge_categories c on c.id=m.category_id where m.version_id=v.id and c.owner_org_id=d.owner_org_id and c.archived_at is null)",
        [orgIds],
      )
      publishedFiles = Number(rows[0]?.total ?? 0)
    }
    report("knowledge-fixture", publishedFiles ? "pass" : "fail", {
      username,
      status: user.status,
      roles: actor.profile.roles,
      hasView,
      hasDownload,
      publishedFiles,
    })
  }
  const attachmentGroups = [
    {
      name: "contracts",
      dir: env.uploadDir,
      sql: "select storage_key as key_name, size from contract_files where deleted_at is null",
    },
    {
      name: "execution",
      dir: env.executionUploadDir,
      sql: "select storage_key as key_name, size from execution_evidence where deleted_at is null",
    },
    {
      name: "headquarters",
      dir: env.headquartersUploadDir,
      sql: "select storage_key as key_name, size from hq_material_files",
    },
    {
      name: "knowledge",
      dir: env.knowledgeUploadDir,
      sql: "select storage_key as key_name, file_size as size from knowledge_versions where storage_key is not null",
    },
  ]
  for (const group of attachmentGroups) {
    const [rows] = await pool.query<RowDataPacket[]>(group.sql)
    let missing = 0
    let wrongSize = 0
    for (const row of rows) {
      const key = String(row.key_name)
      // Storage keys are generated server-side. Never follow suspicious paths outside storage.
      if (
        !key ||
        basename(key) !== key ||
        key.includes("/") ||
        key.includes("\\") ||
        key.includes(":") ||
        key === "." ||
        key === ".."
      ) {
        missing++
        continue
      }
      try {
        const info = await lstat(resolve(group.dir, key))
        if (!info.isFile()) missing++
        else if (info.size !== Number(row.size)) wrongSize++
      } catch {
        missing++
      }
    }
    report("attachments", missing || wrongSize ? "fail" : "pass", {
      group: group.name,
      expected: rows.length,
      missing,
      wrongSize,
    })
  }
}

try {
  await main()
} catch (error) {
  // Driver errors can include SQL values, credentials or private paths. Do not print them.
  const code =
    typeof error === "object" && error && "code" in error ? String(error.code) : "UNKNOWN"
  report("execution", "fail", /^[A-Z0-9_]+$/.test(code) ? code : "UNKNOWN")
} finally {
  await pool.end()
}
console.log(JSON.stringify({ checks }, null, 2))
if (checks.some((item) => item.status === "fail")) process.exitCode = 1
