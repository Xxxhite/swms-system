import assert from "node:assert/strict"
import { resolve } from "node:path"
import { lstat } from "node:fs/promises"
import { env } from "@/utils/env"
import { and, eq, inArray } from "drizzle-orm"
import { readMigrationFiles } from "drizzle-orm/migrator"
import type { RowDataPacket } from "mysql2"
import { app } from "@/app"
import { loadState } from "@/modules/identity/identity.repository"
import { canSupervise } from "@/modules/identity/identity.constants"
import { headquartersPermissionEntries } from "@/modules/headquarters/shared/headquarters-permissions"
import { knowledgePermissions } from "@/modules/knowledge/knowledge-permissions"
import { verifyPassword } from "@/utils/password"
import { db, pool } from "./index"
import * as s from "./schema"

const args = process.argv.slice(2)
const target = args.find((arg) => arg.startsWith("--database="))?.slice(11)
const apply = args.includes("--apply")
const codes = ["DEMO-HQ-TRAINING-01", "DEMO-HQ-TRAINING-02"]
const categoryName = "演示·管理流程资料"
const directoryName = "演示·团队服务目录"
const title = "演示·服务项目执行记录模板"
const content =
  "演示资料：项目计划、服务执行、主管确认及统计核对。\n仅为虚构测试，不含真实服务对象或机构信息。\n"
const grants = {
  project_manager: [
    "headquarters:project:view",
    "headquarters:project:amount",
    "headquarters:project:draft",
    "headquarters:project:submit",
    "headquarters:project:members",
    "headquarters:project:plan",
    "analysis:report:export",
    "knowledge:view",
    "knowledge:change:approve",
  ],
  department: ["headquarters:project:approve"],
  supervisor: ["knowledge:category:maintain", "knowledge:document:maintain"],
  social: ["knowledge:category:maintain"],
} as const
const demoUsers =
  "chief admin executive department department_b project_manager manager_b supervisor senior_director hq_specialist leader leader_b leader_c leader_d social other_social social_c assistant intern pending rejected disabled left social_d"
    .split(" ")
    .sort()
function demoPdf(): string {
  // Small valid single-page PDF, all ASCII so xref offsets are byte offsets.
  const stream = "BT /F1 14 Tf 60 720 Td (Fictional SWMS service template) Tj ET"
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ]
  let pdf = "%PDF-1.4\n"
  const offsets = objects.map((object, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  pdf += "xref\n0 6\n0000000000 65535 f \n"
  for (const offset of offsets) pdf += offset.toString().padStart(10, "0") + " 00000 n \n"
  return pdf + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
}
type ResponseData = {
  id: number
  version: number
  revisionId: number
  token: string
  rows: { id: number }[]
  total: Record<string, unknown>
}
let stage = "target"
async function request(path: string, token?: string, method = "GET", body?: unknown) {
  stage = path
  const headers: Record<string, string> = token ? { authorization: "Bearer " + token } : {}
  if (body && !(body instanceof FormData)) headers["content-type"] = "application/json"
  const response = await app.handle(
    new Request("http://localhost/api" + path, {
      method,
      headers,
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    }),
  )
  assert.equal(response.status, 200, "虚构流程 API 未通过")
  const result = (await response.json()) as { code: number; data: ResponseData }
  assert.equal(result.code, 0)
  return result.data
}
async function run() {
  assert.ok(
    target &&
      target === process.env.DB_NAME &&
      (target === "swms" || /^swms_test_[a-z0-9_]+$/.test(target)),
  )
  assert.ok(
    ["localhost", "127.0.0.1", "::1"].includes(process.env.DB_HOST ?? "") &&
      process.env.NODE_ENV !== "production",
  )
  assert.equal(args.filter((arg) => arg.startsWith("--database=")).length, 1)
  assert.ok(args.every((arg) => arg.startsWith("--database=") || arg === "--apply"))
  const [[actual]] = (await pool.query("select database() as name")) as unknown as [
    [{ name: string }],
    unknown,
  ]
  assert.equal(actual.name, target)
  stage = "migration-check"
  const expected = readMigrationFiles({ migrationsFolder: "./drizzle" })
  const [applied] = await pool.query<RowDataPacket[]>(
    "select hash, created_at from __drizzle_migrations",
  )
  assert.equal(applied.length, expected.length)
  assert.ok(
    expected.every(
      (entry) =>
        applied.filter(
          (row) => Number(row.created_at) === entry.folderMillis && row.hash === entry.hash,
        ).length === 1,
    ),
  )
  const state = await loadState(db)
  assert.deepEqual(state.users.map((user) => user.username).sort(), demoUsers)
  assert.ok(state.users.every((user) => user.name.startsWith("测试·")))
  const find = (username: string) => {
    const user = state.users.find((item) => item.username === username)
    assert.ok(user && user.status === "ACTIVE")
    return user
  }
  const manager = find("project_manager"),
    department = find("department"),
    maintainer = find("supervisor"),
    social = find("social"),
    intern = find("intern")
  const owner = manager.orgId
  assert.ok(
    owner &&
      department.orgId === owner &&
      maintainer.orgId === owner &&
      manager.supervisorId === department.id &&
      maintainer.supervisorId === manager.id &&
      canSupervise(manager.positionCode),
  )
  const socialOrg = social.orgId
  assert.ok(socialOrg && socialOrg === intern.orgId && socialOrg !== owner)
  assert.equal(state.orgs.find((org) => org.id === owner)?.code, "demo-service")
  const oldProjects = await db
    .select()
    .from(s.headquartersProjects)
    .where(inArray(s.headquartersProjects.code, codes))
  const oldCats = await db
    .select()
    .from(s.knowledgeCategories)
    .where(inArray(s.knowledgeCategories.name, [categoryName, directoryName]))
  const oldDocs = await db
    .select()
    .from(s.knowledgeVersions)
    .where(eq(s.knowledgeVersions.title, title))
  stage = "marker-check"
  if (oldProjects.length || oldCats.length || oldDocs.length) {
    assert.equal(oldProjects.length, 2, "存在不完整的总部演示标记")
    assert.equal(oldCats.length, 2, "存在不完整的知识分类标记")
    assert.equal(oldDocs.length, 1, "存在不完整的知识文档标记")
    assert.ok(
      oldProjects.every(
        (row) =>
          row.ownerOrgId === owner &&
          row.directorId === manager.id &&
          row.managerId === manager.id &&
          row.contractAmount === "100000.00" &&
          ["PREPARING", "EXECUTING"].includes(row.status ?? ""),
      ),
    )
    assert.ok(
      oldCats.some(
        (row) => row.name === categoryName && row.ownerOrgId === owner && !row.archivedAt,
      ) &&
        oldCats.some(
          (row) => row.name === directoryName && row.ownerOrgId === socialOrg && !row.archivedAt,
        ),
    )
    assert.ok(oldDocs[0].status === "APPROVED" && oldDocs[0].creatorId === maintainer.id)
    const [published] = await db
      .select()
      .from(s.knowledgeDocuments)
      .where(eq(s.knowledgeDocuments.id, oldDocs[0].documentId))
    assert.ok(published && published.publishedVersionId === oldDocs[0].id && !published.archivedAt)
    for (const item of [...headquartersPermissionEntries, ...knowledgePermissions])
      assert.ok(state.permissions.some((permission) => permission.code === item.code))
    for (const [username, permissions] of Object.entries(grants)) {
      const user = find(username)
      assert.ok(
        permissions.every((permissionCode) =>
          state.extras.some(
            (extra) => extra.userId === user.id && extra.permissionCode === permissionCode,
          ),
        ),
      )
    }
    assert.ok(oldDocs[0].storageKey && /^[a-f0-9-]{36}$/i.test(oldDocs[0].storageKey))
    const file = await lstat(resolve(env.knowledgeUploadDir, oldDocs[0].storageKey))
    assert.ok(file.isFile() && file.size === oldDocs[0].fileSize)
    const completed = await db
      .select({ businessId: s.approvalInstances.businessId })
      .from(s.approvalInstances)
      .innerJoin(s.approvalTasks, eq(s.approvalInstances.id, s.approvalTasks.instanceId))
      .where(
        and(
          inArray(
            s.approvalInstances.businessId,
            oldProjects.map((project) => project.id),
          ),
          eq(s.approvalInstances.businessType, "HEADQUARTERS_INITIATION"),
          eq(s.approvalTasks.approverId, department.id),
          eq(s.approvalTasks.status, "APPROVED"),
        ),
      )
    assert.equal(new Set(completed.map((row) => row.businessId)).size, 2)
    const [review] = await db
      .select({ id: s.knowledgeReviewRequests.id })
      .from(s.knowledgeReviewRequests)
      .where(
        and(
          eq(s.knowledgeReviewRequests.documentId, published.id),
          eq(s.knowledgeReviewRequests.versionId, oldDocs[0].id),
          eq(s.knowledgeReviewRequests.applicantId, maintainer.id),
          eq(s.knowledgeReviewRequests.reviewerId, manager.id),
          eq(s.knowledgeReviewRequests.status, "APPROVED"),
        ),
      )
    assert.ok(review)
    console.log(
      JSON.stringify({
        mode: "already-present",
        headquarters: 2,
        knowledge: 1,
        categories: 2,
        writes: 0,
      }),
    )
    return
  }
  const [district] = await db
    .select({ code: s.administrativeRegions.code })
    .from(s.administrativeRegions)
    .where(and(eq(s.administrativeRegions.level, 3), eq(s.administrativeRegions.enabled, true)))
    .limit(1)
  assert.ok(district)
  console.log(
    JSON.stringify({
      mode: apply ? "apply" : "preview",
      grants,
      headquarters: codes,
      knowledge: title,
      categories: [categoryName, directoryName],
    }),
  )
  if (!apply) return
  stage = "credential-check"
  const password = process.env.DEMO_FIXTURE_PASSWORD ?? process.env.SEED_DEMO_PASSWORD
  assert.ok(password && process.env.JWT_SECRET)
  assert.ok(
    (
      await Promise.all(
        [manager, department, maintainer, social].map((user) =>
          verifyPassword(password, user.passwordHash),
        ),
      )
    ).every(Boolean),
  )
  stage = "catalog-and-grants"
  await db.transaction(async (tx) => {
    for (const item of [...headquartersPermissionEntries, ...knowledgePermissions])
      await tx
        .insert(s.permissions)
        .values(item)
        .onDuplicateKeyUpdate({ set: { code: item.code } })
    for (const [username, permissions] of Object.entries(grants)) {
      const user = find(username)
      for (const permissionCode of permissions)
        await tx
          .insert(s.userExtraPermissions)
          .values({ userId: user.id, permissionCode })
          .onDuplicateKeyUpdate({ set: { permissionCode } })
    }
  })
  const login = async (username: string) =>
    (await request("/auth/login", undefined, "POST", { username, password })).token
  const ownerToken = await login(manager.username),
    departmentToken = await login(department.username)
  const maintainerToken = await login(maintainer.username),
    socialToken = await login(social.username)
  for (const [index, code] of codes.entries()) {
    stage = "hq-draft"
    // Seed only labelled synthetic contract facts; subsequent state transitions use the real API.
    const [project]: { id: number }[] = await db
      .insert(s.headquartersProjects)
      .values({
        code,
        name: "演示·社区支持项目 " + (index + 1),
        category: index ? "FUND" : "HEADQUARTERS",
        ownerOrgId: owner,
        directorId: manager.id,
        managerId: manager.id,
        signerId: manager.id,
        signingEntity: "虚构社工机构",
        partnerNameSnapshot: "虚构合作方",
        districtCode: district.code,
        signedOn: "2026-05-01",
        startDate: "2026-05-01",
        endDate: "2026-12-30",
        purpose: "虚构服务项目管理演示",
        contractAmount: "100000.00",
        status: "DRAFT",
      })
      .$returningId()
    const path: string = "/headquarters/projects/" + project.id
    await request(path + "/submit", ownerToken, "POST", { version: 1, approverId: department.id })
    const [task] = await db
      .select({ id: s.approvalTasks.id, version: s.approvalTasks.version })
      .from(s.approvalTasks)
      .innerJoin(s.approvalInstances, eq(s.approvalTasks.instanceId, s.approvalInstances.id))
      .where(
        and(
          eq(s.approvalInstances.businessId, project.id),
          eq(s.approvalInstances.businessType, "HEADQUARTERS_INITIATION"),
          eq(s.approvalTasks.approverId, department.id),
        ),
      )
    assert.ok(task)
    await request("/headquarters/approvals/" + task.id + "/approve", departmentToken, "POST", {
      version: task.version,
      comment: "虚构立项验收",
    })
    // One project remains PREPARING for interactive plan demonstration.
    if (index === 0) {
      const [record] = await db
        .select({ version: s.headquartersProjects.version })
        .from(s.headquartersProjects)
        .where(eq(s.headquartersProjects.id, project.id))
      let version = (
        await request(path + "/plan", ownerToken, "PUT", {
          version: record.version,
          summary: "虚构实施方案",
          milestones: [{ title: "服务记录核对", dueDate: "2026-12-20" }],
        })
      ).version
      version = (await request(path + "/plan/confirm", ownerToken, "POST", { version })).version
      version = (
        await request(path + "/metrics", ownerToken, "PUT", {
          id: null,
          version,
          name: "服务活动场次",
          definition: "每次独立活动计一次",
          unit: "场",
          standardId: null,
        })
      ).version
      const metric: { id: number } = (await request(path + "/metrics", ownerToken)).rows[0]
      assert.ok(metric)
      version = (
        await request(path + "/metrics/" + metric.id + "/target", ownerToken, "PUT", {
          version,
          kind: "QUANTITATIVE",
          quantity: "20",
        })
      ).version
      await request(path + "/start", ownerToken, "POST", { version })
    }
  }
  const cat = await request("/knowledge/categories", maintainerToken, "POST", {
    name: categoryName,
    description: "虚构管理流程资料",
  })
  await request("/knowledge/categories", socialToken, "POST", {
    name: directoryName,
    description: "虚构团队目录，不授予实习生下载",
  })
  const form = new FormData()
  for (const [key, value] of Object.entries({
    title,
    summary: "仅供虚构演示",
    body: content,
    keywords: "演示 管理流程",
    categoryIds: String(cat.id),
  }))
    form.set(key, value)
  form.set(
    "file",
    new File([demoPdf()], "fictional-service-template.pdf", { type: "application/pdf" }),
  )
  const doc = await request("/knowledge/drafts", maintainerToken, "POST", form)
  const opened = await request(
    "/knowledge/drafts/" + doc.id + "/request",
    maintainerToken,
    "POST",
    {
      kind: "DOCUMENT_PUBLISH",
      revisionId: doc.revisionId,
      version: doc.version,
      reason: "虚构演示资料发布申请",
    },
  )
  await request("/knowledge/requests/" + opened.id + "/decision", ownerToken, "POST", {
    status: "APPROVED",
  })
  console.log(JSON.stringify({ mode: "applied", headquarters: 2, knowledge: 1, categories: 2 }))
}
try {
  await run()
} catch {
  console.error(
    JSON.stringify({
      status: "failed",
      stage,
      reason: "核对目标、虚构账号、已有标记及业务状态；未完成时不自动重置或重复写入",
    }),
  )
  process.exitCode = 1
} finally {
  await pool.end()
}
