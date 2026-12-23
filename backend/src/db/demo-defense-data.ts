import assert from "node:assert/strict"
import { and, eq } from "drizzle-orm"
import { app } from "@/app"
import { businessDate, nextDay } from "@/modules/task/task-calendar"
import { reconcileInstitutionAdmin } from "@/modules/identity/identity.seed.repository"
import { db } from "./index"
import * as s from "./schema"

type User = typeof s.users.$inferSelect
type Versioned = { id: number; version: number }
type Row = { id: number }
type Call = <T = Versioned>(
  path: string,
  username: string,
  method?: string,
  body?: unknown,
) => Promise<T>
type Fixture = {
  call: Call
  people: (name: string) => User
  day: (offset: number) => string
  download: (path: string, username: string) => Promise<Uint8Array>
}

const keys = () => crypto.randomUUID()
const hq = (entries: string[]) => entries.map((entry) => "headquarters:project:" + entry)
const managerGrants = hq([
  "view",
  "draft",
  "amount",
  "submit",
  "members",
  "dimensions",
  "plan",
  "outcome",
  "outcome-review",
  "change",
  "material-manage",
  "assessment",
  "closure",
  "terminate",
  "receivable-view",
  "installment",
  "receipt",
  "followup-view",
  "followup-create",
  "followup-complete",
])
const reviewerGrants = hq([
  "view",
  "approve",
  "amount",
  "receivable-view",
  "outcome-review",
  "change-review",
  "material-check",
  "closure-review",
  "terminate-review",
  "receipt-review",
])
const knowledgeMaintainer = ["knowledge:category:maintain", "knowledge:document:maintain"]

export async function configureDefenseFixtures(
  adminPassword: string,
  demoPassword: string,
): Promise<Fixture> {
  const users = await db.select().from(s.users)
  const people = (name: string) => {
    const user = users.find((u) => u.username === name)
    assert.ok(user && user.status === "ACTIVE", "缺少有效虚构责任人：" + name)
    return user
  }
  // Narrow, explicit per-person duties: no global changes to ordinary roles.
  const grants = {
    project_manager: [...managerGrants, "knowledge:view", "knowledge:change:approve"],
    manager_b: [...managerGrants, "knowledge:view", "knowledge:change:approve"],
    department: reviewerGrants,
    department_b: reviewerGrants,
    supervisor: [...hq(["view", "outcome"]), ...knowledgeMaintainer],
    senior_director: [
      ...hq(["view", "outcome"]),
      "knowledge:view",
      "knowledge:document:download",
      ...knowledgeMaintainer,
    ],
    social: ["knowledge:category:maintain"],
  }
  const catalog = new Set((await db.select().from(s.permissions)).map((p) => p.code))
  await db.transaction(async (tx) => {
    for (const [username, permissionCodes] of Object.entries(grants)) {
      for (const permissionCode of permissionCodes) {
        assert.ok(catalog.has(permissionCode), "缺少权限目录：" + permissionCode)
        await tx
          .insert(s.userExtraPermissions)
          .values({ userId: people(username).id, permissionCode })
          .onDuplicateKeyUpdate({ set: { permissionCode } })
      }
    }
  })
  await reconcileInstitutionAdmin(db, true)
  const tokens = new Map<string, string>()
  const raw = async <T>(
    path: string,
    token: string | undefined,
    method: string,
    body?: unknown,
  ) => {
    const headers: Record<string, string> = token ? { authorization: "Bearer " + token } : {}
    if (body !== undefined && !(body instanceof FormData))
      headers["content-type"] = "application/json"
    const response = await app.handle(
      new Request("http://localhost/api" + path, {
        method,
        headers,
        body:
          body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      }),
    )
    const result = (await response.json()) as { code: number; message: string; data: T }
    // Avoid logging request bodies, token, or passwords; only safe route, status and message.
    assert.ok(
      response.status === 200 && result.code === 0,
      method + " " + path + " " + response.status + " " + result.code + " " + result.message,
    )
    return result.data
  }
  const call: Call = async <T = Versioned>(
    path: string,
    username: string,
    method = "GET",
    body?: unknown,
  ) => {
    let token = tokens.get(username)
    if (!token) {
      people(username)
      token = (
        await raw<{ token: string }>("/auth/login", undefined, "POST", {
          username,
          password: username === "admin" ? adminPassword : demoPassword,
        })
      ).token
      tokens.set(username, token)
    }
    return raw<T>(path, token, method, body)
  }
  const download = async (path: string, username: string) => {
    await call("/auth/profile", username)
    const token = tokens.get(username)
    assert.ok(token)
    const response = await app.handle(
      new Request("http://localhost/api" + path, { headers: { Authorization: "Bearer " + token } }),
    )
    assert.equal(response.status, 200, path + " 文件下载失败")
    return new Uint8Array(await response.arrayBuffer())
  }
  const today = businessDate()
  return { call, people, download, day: (offset) => nextDay(today, offset) }
}

function pdf(label: string) {
  assert.match(label, /^[a-zA-Z0-9 -]+$/)
  const stream = "BT /F1 14 Tf 60 720 Td (" + label + " - fictional SWMS data) Tj ET"
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ]
  let content = "%PDF-1.4\n"
  const offsets = objects.map((object, i) => {
    const offset = content.length
    content += i + 1 + " 0 obj\n" + object + "\nendobj\n"
    return offset
  })
  const xref = content.length
  content += "xref\n0 6\n0000000000 65535 f \n"
  for (const offset of offsets) content += offset.toString().padStart(10, "0") + " 00000 n \n"
  content += "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n"
  return new File([content], label + ".pdf", { type: "application/pdf" })
}

export async function seedHeadquarters({ call, people, day }: Fixture) {
  const manager = "project_manager",
    reviewer = "department",
    member = "supervisor"
  const m = people(manager),
    r = people(reviewer),
    worker = people(member)
  assert.equal(m.orgId, r.orgId)
  const partner = (await db.select().from(s.resources)).find((row) => row.name === "清禾公益基金会")
  assert.ok(partner)
  const read = async (id: number) => {
    const [p] = await db
      .select()
      .from(s.headquartersProjects)
      .where(eq(s.headquartersProjects.id, id))
    assert.ok(p)
    return p
  }
  const samples = []
  const cases = [
    ["馨守护·儿童友好社区共建", "ARCHIVED"],
    ["馨起点·新就业群体同行计划", "EXECUTING"],
    ["馨生活·居家长者安全守护", "TERMINATED"],
    ["馨+·公益伙伴协力计划", "PREPARING"],
    ["社区阅读与家庭陪伴基金", "PENDING"],
    ["馨生·社区文化伙伴行动", "DRAFT"],
    ["社区共治与志愿力量培育", "CLOSURE_PENDING"],
    ["家长支持与社区学习计划", "CHANGE_PENDING"],
    ["邻里合作与公益服务联合行动", "EXECUTING_EXCESS"],
  ] as const
  for (const [index, [name, state]] of cases.entries()) {
    const draft = {
      name,
      category: index % 2 ? "FUND" : "HEADQUARTERS",
      signingEntity: "温馨社工总部（虚构）",
      ...(index === 0 ? { partnerId: partner.id } : {}),
      partnerNameSnapshot: ["清禾公益基金会", "晴川社区发展中心", "青云社区服务中心"][index % 3],
      districtCode: ["440304", "440305", "440303"][index % 3],
      startDate: day(-90),
      endDate: day(90),
      purpose: "面向社区居民提供资源连接、能力培育与参与支持，形成可追溯的活动及服务记录",
      contractAmount: index < 2 ? "100000.00" : String(80000 + index * 10000),
    }
    const created = await call("/headquarters/projects", manager, "POST", draft)
    const id = created.id,
      path = "/headquarters/projects/" + id
    const current = () => read(id)
    const version = async () => (await current()).version
    await call(path + "/members", manager, "PUT", {
      version: await version(),
      managerId: m.id,
      signerId: m.id,
      members: [{ userId: worker.id, role: "MEMBER" }],
    })
    if (state !== "DRAFT") {
      await call(path + "/submit", manager, "POST", { version: await version(), approverId: r.id })
      if (state !== "PENDING") {
        const [task] = await db
          .select({ id: s.approvalTasks.id, version: s.approvalTasks.version })
          .from(s.approvalTasks)
          .innerJoin(s.approvalInstances, eq(s.approvalInstances.id, s.approvalTasks.instanceId))
          .where(
            and(
              eq(s.approvalInstances.businessId, id),
              eq(s.approvalInstances.businessType, "HEADQUARTERS_INITIATION"),
            ),
          )
        assert.ok(task)
        await call("/headquarters/approvals/" + task.id + "/approve", reviewer, "POST", {
          version: task.version,
          comment: "项目目标和分工已核对",
        })
      }
    }
    if (!["DRAFT", "PENDING", "PREPARING"].includes(state)) {
      await call(path + "/plan", manager, "PUT", {
        version: await version(),
        summary: "建立协作网络、完成服务开展和实际成效核对",
        milestones: [
          { title: "组织协调及社区需求核实", dueDate: day(-30) },
          { title: "服务资料与成果核验", dueDate: day(30) },
        ],
      })
      await call(path + "/plan/confirm", manager, "POST", { version: await version() })
      await call(path + "/metrics", manager, "PUT", {
        version: await version(),
        id: null,
        name: "社区服务活动",
        definition: "每次独立活动计一次，不重复累计更正版本",
        unit: "场",
        standardId: null,
      })
      const metrics = await call<{ rows: Row[] }>(path + "/metrics", manager)
      const metric = metrics.rows[0]!
      await call(path + "/metrics/" + metric.id + "/target", manager, "PUT", {
        version: await version(),
        kind: "QUANTITATIVE",
        quantity: "20",
      })
      await call(path + "/metrics", manager, "PUT", {
        version: await version(),
        id: null,
        name: "服务模式与经验总结",
        definition: "由实际服务过程形成工作方法记录，独立确认事实",
        unit: "项",
        standardId: null,
      })
      const second = (await call<{ rows: Row[] }>(path + "/metrics", manager)).rows[1]!
      await call(path + "/metrics/" + second.id + "/target", manager, "PUT", {
        version: await version(),
        kind: "QUALITATIVE",
        criterion: "完成一次服务模式复盘和经验整理",
      })
      await call(path + "/start", manager, "POST", { version: await version() })

      const payload = {
        metricId: metric.id,
        serviceDate: day(-12),
        sourceDescription: "社区工作坊与合作方活动签收记录",
        quantity: "4",
        sourceKey: "activity-report-01",
        requestKey: keys(),
      }
      const outcome = await call(path + "/outcomes", manager, "POST", payload)
      const outVer = async (oid: number) => {
        const [record] = await db
          .select()
          .from(s.headquartersOutcomes)
          .where(eq(s.headquartersOutcomes.id, oid))
        assert.ok(record)
        return record.version
      }
      const submit = async (oid: number, decision: "CONFIRMED" | "RETURNED" | null) => {
        await call(path + "/outcomes/" + oid + "/submit", manager, "POST", {
          version: await outVer(oid),
          reviewerId: r.id,
        })
        if (decision) {
          const [review] = await db
            .select()
            .from(s.headquartersOutcomeReviews)
            .where(
              and(
                eq(s.headquartersOutcomeReviews.outcomeId, oid),
                eq(s.headquartersOutcomeReviews.status, "PENDING"),
              ),
            )
          assert.ok(review)
          await call("/headquarters/outcome-reviews/" + review.id + "/decision", reviewer, "POST", {
            decision,
            reason: decision === "RETURNED" ? "请补充一次活动的有效记录" : "服务依据与活动次数一致",
          })
        }
      }
      await submit(outcome.id, "RETURNED")
      await call(path + "/outcomes/" + outcome.id, manager, "PATCH", {
        version: await outVer(outcome.id),
        serviceDate: day(-12),
        sourceDescription: payload.sourceDescription,
        quantity: "5",
      })
      await submit(outcome.id, "CONFIRMED")
      const correction = await call(
        path + "/outcomes/" + outcome.id + "/correction",
        manager,
        "POST",
        { version: await outVer(outcome.id), reason: "核实遗漏的一场活动" },
      )
      await call(path + "/outcomes/" + correction.id, manager, "PATCH", {
        version: await outVer(correction.id),
        serviceDate: day(-12),
        sourceDescription: payload.sourceDescription,
        quantity: "6",
      })
      await submit(correction.id, "CONFIRMED")
      if (state === "EXECUTING") {
        const qualitative = await call(path + "/outcomes", member, "POST", {
          metricId: second.id,
          serviceDate: day(-7),
          sourceDescription: "团队服务复盘纪要",
          description: "总结了社区资源协调和居民参与组织方法，形成下一阶段可复用工作建议",
          sourceKey: "qualitative-summary-01",
          requestKey: keys(),
        })
        await call(path + "/outcomes/" + qualitative.id + "/submit", member, "POST", {
          version: await outVer(qualitative.id),
          reviewerId: m.id,
        })
        const [review] = await db
          .select()
          .from(s.headquartersOutcomeReviews)
          .where(
            and(
              eq(s.headquartersOutcomeReviews.outcomeId, qualitative.id),
              eq(s.headquartersOutcomeReviews.status, "PENDING"),
            ),
          )
        assert.ok(review)
        await call("/headquarters/outcome-reviews/" + review.id + "/decision", manager, "POST", {
          decision: "CONFIRMED",
          reason: "项目经理核对成员总结与实际工作事实",
        })
      }
      const change = await call(path + "/changes", manager, "POST", {
        version: await version(),
        reviewerId: r.id,
        reason: "与协作单位重新核对执行期活动目标",
        kind: "TARGET",
        metricId: metric.id,
        quantity: "10",
      })
      if (state !== "CHANGE_PENDING")
        await call("/headquarters/change-reviews/" + change.id + "/decision", reviewer, "POST", {
          decision: "APPROVED",
          reason: "基线调整留痕",
        })
      if (state === "CHANGE_PENDING") {
        samples.push({ id, name, status: (await current()).status, case: state })
        continue
      }
      const material = await call(path + "/materials", manager, "POST", {
        name: "服务过程证据及合作总结",
        required: true,
        responsibleId: worker.id,
      })
      const upload = async (label: string) => {
        const f = new FormData()
        f.set("file", pdf(label))
        return call<{ revision: number }>(
          path + "/materials/" + material.id + "/file",
          member,
          "POST",
          f,
        )
      }
      const first = await upload("service-recap-draft")
      await call(path + "/materials/" + material.id + "/check", reviewer, "POST", {
        revision: first.revision,
        decision: "RETURNED",
        reason: "请补录合作单位核实事项",
      })
      const revision = await upload("service-recap-confirmed")
      await call(path + "/materials/" + material.id + "/check", reviewer, "POST", {
        revision: revision.revision,
        decision: "ACCEPTED",
        reason: "证据完整",
      })
      await call(path + "/evaluations", manager, "POST", {
        phase: "MIDTERM",
        subject: "项目阶段回顾",
        assessmentDate: day(-8),
        conclusion: "协作模式逐步稳定，继续关注活动目标完成情况",
      })
      if (state === "EXECUTING") {
        const followup = await call("/analysis/headquarters/followups", "admin", "POST", {
          projectId: id,
          sourceKind: "OUTCOME",
          sourceId: metric.id,
          ownerId: m.id,
          title: "核对社区活动成果偏差",
          notes: "有效成果6场，相对调整后10场目标存在偏差",
          dueDate: day(7),
          requestKey: keys(),
        })
        await call(
          "/analysis/headquarters/followups/" + followup.id + "/complete",
          manager,
          "POST",
          {
            version: 1,
            result: "已经与合作方确认剩余活动的组织安排，并跟进目标进展",
          },
        )
        await call(path + "/materials", manager, "POST", {
          name: "后续汇报及结项清单",
          required: false,
          responsibleId: worker.id,
        })
        const pending = await call(path + "/outcomes", manager, "POST", {
          ...payload,
          sourceKey: "activity-report-02",
          requestKey: keys(),
          quantity: "1",
        })
        await submit(pending.id, null)
      }

      const amount = draft.contractAmount
      await call(path + "/installments", manager, "PUT", {
        version: await version(),
        rows:
          state === "TERMINATED"
            ? [
                { id: null, name: "首期预付款", amount: "40000", dueDate: day(-10), isTail: false },
                {
                  id: null,
                  name: "后期结项款",
                  amount: String(Number(amount) - 40000),
                  dueDate: day(45),
                  isTail: true,
                },
              ]
            : [{ id: null, name: "项目应收", amount, dueDate: day(-10), isTail: true }],
      })
      const [installment] = await db
        .select()
        .from(s.headquartersInstallments)
        .where(eq(s.headquartersInstallments.projectId, id))
      assert.ok(installment)
      const receipt = async (value: string) =>
        call(path + "/receipts", manager, "POST", {
          installmentId: installment.id,
          amount: value,
          receivedDate: day(-2),
          requestKey: keys(),
        })
      if (state === "ARCHIVED") {
        const received = await receipt("58000")
        const corrected = await call(path + "/receipts/correction", manager, "POST", {
          installmentId: installment.id,
          originalId: received.id,
          reviewerId: r.id,
          amount: "50000",
          receivedDate: day(-2),
          reason: "核对银行到账单的实际金额",
          requestKey: keys(),
        })
        await call("/headquarters/projects/receipt-reviews/decision", reviewer, "POST", {
          receiptId: corrected.id,
          decision: "APPROVE",
          comment: "原记录不再生效",
        })
        const closure = await call(path + "/closure", manager, "POST", {
          version: await version(),
          reviewerId: r.id,
          report: "说明已完成服务及结项责任",
          actualDate: day(0),
          actualAmount: "90000",
          allocation: [{ id: installment.id, amount: "90000" }],
          differenceReason: "实际确认合同范围调减",
          shortfallReason: "配合合作方调整实际活动次数",
        })
        await call(
          "/headquarters/disposition-reviews/" + closure.id + "/decision",
          reviewer,
          "POST",
          { kind: "CLOSURE", decision: "APPROVED", reason: "核对有效成果、材料和应收调整" },
        )
        await receipt("40000")
      } else if (state === "EXECUTING") {
        await receipt("40000.01")
        await receipt("59999.99")
      } else if (state === "EXECUTING_EXCESS") {
        await receipt("160000.01")
      } else if (state === "TERMINATED") {
        const termination = await call(path + "/termination", manager, "POST", {
          version: await version(),
          reviewerId: r.id,
          reason: "虚构合作方终止后续执行，保留原服务证据",
        })
        await call(
          "/headquarters/disposition-reviews/" + termination.id + "/decision",
          reviewer,
          "POST",
          { kind: "TERMINATION", decision: "APPROVED", reason: "同意终止，保留应收与历史" },
        )
      } else if (state === "CLOSURE_PENDING") {
        await receipt("15000")
        await call("/analysis/headquarters/followups", "admin", "POST", {
          projectId: id,
          sourceKind: "RECEIVABLE",
          sourceId: installment.id,
          ownerId: m.id,
          title: "联系合作方核实逾期回款",
          notes: "合约应收尚有余额，请及时核对实际回款安排",
          dueDate: day(5),
          requestKey: keys(),
        })
        await call(path + "/closure", manager, "POST", {
          version: await version(),
          reviewerId: r.id,
          report: "本期成果已核对，待独立验收",
          actualDate: day(0),
          actualAmount: amount,
          shortfallReason: "依现场情况调整活动数量",
        })
      }
    }
    samples.push({ id, name, status: (await current()).status, case: state })
  }
  return samples
}

export async function seedKnowledge({ call, download }: Fixture) {
  const samples = []
  const definitions = [
    ["supervisor", "project_manager", "社区需求与服务规范", "社区服务需求评估指引", "APPROVED"],
    ["supervisor", "project_manager", "项目过程管理", "项目活动记录与归档规范", "PENDING"],
    ["supervisor", "project_manager", "项目过程管理", "家庭访问服务记录模板", "RETURNED"],
    ["senior_director", "manager_b", "长者服务与案例", "长者探访风险识别清单", "APPROVED"],
    ["senior_director", "manager_b", "长者服务与案例", "社区长者健康活动方案", "DRAFT"],
  ] as const
  const categories = new Map<string, number>()
  for (const [index, [owner, reviewer, category, title, status]] of definitions.entries()) {
    if (!categories.has(category)) {
      const item = await call("/knowledge/categories", owner, "POST", {
        name: category,
        description: "虚构服务知识与管理实践资料",
      })
      categories.set(category, item.id)
    }
    const form = new FormData()
    for (const [key, value] of Object.entries({
      title,
      summary: "社工项目管理经验和标准化工作方法",
      body: "建立服务对象需求记录，复核参与数据和工作进展，保留过程依据。虚构演示样例。",
      keywords: "服务 管理 指引",
      categoryIds: String(categories.get(category)),
    }))
      form.set(key, value)
    form.set("file", pdf("knowledge-guideline-" + index))
    const doc = await call<{ id: number; version: number; revisionId: number }>(
      "/knowledge/drafts",
      owner,
      "POST",
      form,
    )
    if (status !== "DRAFT") {
      const request = await call("/knowledge/drafts/" + doc.id + "/request", owner, "POST", {
        kind: "DOCUMENT_PUBLISH",
        revisionId: doc.revisionId,
        version: doc.version,
        reason: "提交主管核对发布",
      })
      if (status !== "PENDING")
        await call("/knowledge/requests/" + request.id + "/decision", reviewer, "POST", {
          status,
          note: "核对资料来源与适用范围",
        })
    }
    if (index === 0 && status === "APPROVED") {
      const [current] = await db
        .select()
        .from(s.knowledgeDocuments)
        .where(eq(s.knowledgeDocuments.id, doc.id))
      assert.ok(current)
      form.set("version", String(current.version))
      form.set("summary", "修订版：新增服务对象需求变化与后续复核办法")
      form.set("file", pdf("knowledge-guideline-revised"))
      const revision = await call<{ id: number; version: number; revisionId: number }>(
        "/knowledge/drafts/" + doc.id,
        owner,
        "POST",
        form,
      )
      const next = await call("/knowledge/drafts/" + doc.id + "/request", owner, "POST", {
        kind: "DOCUMENT_PUBLISH",
        version: revision.version,
        revisionId: revision.revisionId,
        reason: "确认更新后的服务规范",
      })
      await call("/knowledge/requests/" + next.id + "/decision", reviewer, "POST", {
        status: "APPROVED",
        note: "修改有依据",
      })
      const bytes = await download("/knowledge/documents/" + doc.id + "/download", owner)
      assert.deepEqual(
        bytes,
        new Uint8Array(await pdf("knowledge-guideline-revised").arrayBuffer()),
      )
    }
    samples.push({ id: doc.id, title, status })
  }
  await call("/knowledge/categories", "social", "POST", {
    name: "团队服务工作目录",
    description: "一线社工组织目录，实习生只可查询目录",
  })
  return samples
}

export async function seedServiceTasks({ call, people, day }: Fixture) {
  const manager = "project_manager",
    leader = "leader",
    worker = "social"
  const m = people(manager),
    l = people(leader),
    w = people(worker)
  assert.ok(w.orgId && l.orgId === w.orgId)
  const teamId = w.orgId
  const [project] = await db.select().from(s.projects).where(eq(s.projects.code, "DEMO3-1"))
  assert.ok(project && project.directorId === m.id)
  const [contract] = await db
    .select()
    .from(s.projectContracts)
    .where(eq(s.projectContracts.projectId, project.id))
  assert.ok(contract)
  const base = "/service/contract-package-projects/" + project.id
  const indicatorIds: number[] = []
  for (const [name, unit, mode, goal] of [
    ["社区独立服务人数", "人", "PEOPLE", "30"],
    ["工作人员有效服务小时", "小时", "STAFF_HOURS", "60"],
    ["主题活动参与人次", "人次", "VISITS", "100"],
    ["有效服务场次", "场", "SCENES", "30"],
    ["社区需求分析资料", "份", "MANUAL", "20"],
  ] as const) {
    const indicator = await call(base + "/indicators", manager, "POST", {
      name,
      unit,
      definition: "按实际服务来源独立核算，审批后生效",
      targetValue: goal,
    })
    const indicatorPath = base + "/indicators/" + indicator.id
    const version = async () => {
      const [row] = await db
        .select()
        .from(s.projectIndicators)
        .where(eq(s.projectIndicators.id, indicator.id))
      assert.ok(row)
      return row.version
    }
    await call(indicatorPath + "/allocations", manager, "PUT", {
      version: await version(),
      targets: [{ teamId, targetValue: goal }],
    })
    await call(indicatorPath + "/activate", manager, "POST", { version: await version() })
    await call("/service/indicators/" + indicator.id + "/calculation-rule", manager, "PUT", {
      mode,
      effectiveDate: contract.startDate,
      revision: 0,
      reason: "虚构样例初始统计口径",
    })
    const [target] = await db
      .select()
      .from(s.teamIndicatorTargets)
      .where(
        and(
          eq(s.teamIndicatorTargets.indicatorId, indicator.id),
          eq(s.teamIndicatorTargets.teamId, teamId),
        ),
      )
    assert.ok(target)
    const plan = await call("/service/plans", manager, "POST", {
      targetId: target.id,
      mode: "MILESTONE",
      effectiveDate: contract.startDate,
      reason: "根据项目合同安排工作量",
      periods: [{ startDate: contract.startDate, endDate: contract.endDate, targetValue: goal }],
    })
    await call("/service/plans/" + plan.id + "/publish", manager, "POST", {
      version: (await call("/service/plans/" + plan.id, manager)).version,
    })
    indicatorIds.push(indicator.id)
  }
  // Publish existing contract targets as monthly plans too; retain existing manual record histories.
  const targets = await db
    .select({ id: s.teamIndicatorTargets.id, indicatorId: s.teamIndicatorTargets.indicatorId })
    .from(s.teamIndicatorTargets)
    .innerJoin(s.projectIndicators, eq(s.teamIndicatorTargets.indicatorId, s.projectIndicators.id))
    .where(
      and(eq(s.projectIndicators.projectId, project.id), eq(s.teamIndicatorTargets.teamId, teamId)),
    )
  for (const target of targets.filter((t) => !indicatorIds.includes(t.indicatorId))) {
    const plan = await call("/service/plans", manager, "POST", {
      targetId: target.id,
      mode: "MONTHLY",
      effectiveDate: contract.startDate,
      reason: "按合同各月分解现有目标",
    })
    await call("/service/plans/" + plan.id + "/publish", manager, "POST", {
      version: (await call("/service/plans/" + plan.id, manager)).version,
    })
  }

  const tasks = []
  const at = (offset: number, hour: string) => day(offset) + "T" + hour + ":00:00+08:00"
  const createTask = async (
    title: string,
    offset: number,
    start: string,
    end: string,
    indicators: number[],
    recurrence?: { frequency: "DAILY"; until: string },
  ) => {
    const body = {
      projectId: project.id,
      teamId,
      title,
      form: "COLLECTIVE",
      kind: indicators.length ? "INDICATOR" : "OTHER",
      pointId: null,
      location: "社区服务活动室",
      address: "虚构社区服务点",
      regionCode: "440304",
      startAt: at(offset, start),
      endAt: at(offset, end),
      leaderId: w.id,
      staffIds: [w.id],
      expectedPeople: 12,
      description: "社区居民参与与互助服务",
      evidence: "活动资料及服务记录",
      indicators: indicators.map((indicatorId) => ({ indicatorId, plannedValue: "1" })),
      resources: [],
      ...(recurrence ? { recurrence } : {}),
    }
    const preview = await call<{ previewToken: string }>(
      "/service/tasks/preview",
      manager,
      "POST",
      body,
    )
    const task = await call(
      recurrence ? "/service/tasks/batch" : "/service/tasks",
      manager,
      "POST",
      {
        ...body,
        requestKey: keys(),
        previewToken: preview.previewToken,
        conflictReason: "两场活动共用同一对象与工作人员，按服务时段合并核算",
      },
    )
    return task.id
  }
  const first = await createTask(
    "社区互助·居民参与工作坊",
    -3,
    "13",
    "15",
    indicatorIds.slice(0, 2),
  )
  const second = await createTask(
    "社区互助·支持网络分享会",
    -3,
    "14",
    "16",
    indicatorIds.slice(0, 2),
  )
  const participant = await call("/service/participants", worker, "POST", {
    taskId: first,
    projectId: project.id,
    name: "虚构服务对象·小林",
    requestKey: keys(),
  })
  for (const [taskId, start, end] of [
    [first, "13", "15"],
    [second, "14", "16"],
  ] as const) {
    const f = new FormData()
    f.set("file", pdf("community-activity-record"))
    f.set("requestKey", keys())
    const evidence = await call("/service/tasks/" + taskId + "/outcome/evidence", worker, "POST", f)
    const path = "/service/tasks/" + taskId + "/registration"
    const detail = await call<{
      taskVersion: number
      sourceVersion: number
      outcomeVersion: number
      rules: { indicatorId: number; mode: string }[]
    }>(path, worker)
    await call(path, worker, "PUT", {
      taskVersion: detail.taskVersion,
      sourceVersion: detail.sourceVersion,
      outcomeVersion: detail.outcomeVersion,
      requestKey: keys(),
      startAt: at(-3, start),
      endAt: at(-3, end),
      summary: "已完成居民互助活动，登记同一服务对象及实际工作人员时段",
      evidenceIds: [evidence.id],
      indicators: detail.rules.map((rule) => ({
        indicatorId: rule.indicatorId,
        value: "0",
        participantIds: rule.mode === "PEOPLE" ? [participant.id] : [],
        intervals:
          rule.mode === "STAFF_HOURS"
            ? [{ userId: w.id, startAt: at(-3, start), endAt: at(-3, end) }]
            : [],
      })),
    })
    const out = "/service/tasks/" + taskId + "/outcome"
    const draft = await call<{
      outcome: { version: number }
      sourceVersion: number
      records: { recordId: number; record: { status: string; submittedAt: string | null } }[]
    }>(out, worker)
    const submitted = await call<{ instanceIds: number[] }>(out + "/submit", worker, "POST", {
      version: draft.outcome.version,
      sourceVersion: draft.sourceVersion,
      recordIds: draft.records
        .filter((row) => row.record.status === "DRAFT" && !row.record.submittedAt)
        .map((row) => row.recordId),
      requestKey: keys(),
    })
    for (const instanceId of submitted.instanceIds) {
      const [task] = await db
        .select()
        .from(s.approvalTasks)
        .where(eq(s.approvalTasks.instanceId, instanceId))
      assert.ok(task && task.approverId === l.id)
      const body = {
        version: task.version,
        decisions: [],
        comment: "核对虚构服务来源及重复对象、工作人员时段",
      }
      const prefix = "/approvals/tasks/" + task.id
      const preview = await call<{ previewToken: string }>(
        prefix + "/outcome-preview",
        leader,
        "POST",
        body,
      )
      await call(prefix + "/approve", leader, "POST", {
        ...body,
        previewToken: preview.previewToken,
      })
    }
    tasks.push({ taskId, start, end, state: "submitted-and-approved" })
  }
  await call("/service/tasks/" + first + "/feedback", worker, "PUT", {
    version: 0,
    requestKey: keys(),
    satisfiedCount: 2,
    neutralCount: 1,
    dissatisfiedCount: 0,
    source: "PAPER",
    sourceNote: "",
    feedbackDate: day(-2),
    suggestions: "下一次增加居民互动与体验活动",
  })

  const waiting = await createTask("亲子阅读与陪伴活动", -1, "10", "11", indicatorIds.slice(2))
  const scheduled = await createTask("社区志愿者交流活动", 2, "10", "11", [])
  const cancelled = await createTask("合作单位服务点踩勘", 3, "14", "15", [])
  await call("/service/tasks/" + cancelled + "/cancel", manager, "POST", {
    version: (await call("/service/tasks/" + cancelled, manager)).version,
    reason: "合作方需调整服务点开放时间",
  })
  const recurring = await createTask("长者服务问询日常联系", 5, "09", "10", [], {
    frequency: "DAILY",
    until: day(7),
  })
  const sources = await call<{
    sources: {
      sourceType: string
      projectId: number
      teamId: number
      sourceId: number
      owners: { id: number }[]
    }[]
  }>("/management-followups/candidates", manager)
  const selected = sources.sources.find(
    (row) =>
      row.sourceType === "PROJECT" &&
      row.projectId === project.id &&
      row.teamId === teamId &&
      row.owners.some((o) => o.id === w.id),
  )
  assert.ok(selected)
  const followup = await call("/management-followups", manager, "POST", {
    projectId: project.id,
    teamId,
    sourceId: project.id,
    sourceType: "PROJECT",
    title: "追踪服务活动互动改进",
    description: "根据三份服务反馈完善下一次居民活动",
    ownerId: w.id,
    dueDate: day(7),
    requestKey: keys(),
  })
  await call("/management-followups/" + followup.id + "/transition", worker, "POST", {
    version: (await call("/management-followups/" + followup.id, worker)).version,
    requestKey: keys(),
    action: "START",
    note: "已开始与团队讨论服务互动方式",
  })
  await call("/management-followups/" + followup.id + "/transition", worker, "POST", {
    version: (await call("/management-followups/" + followup.id, worker)).version,
    requestKey: keys(),
    action: "COMPLETE",
    note: "将互动讨论纳入后续活动，记录安排并确认跟进完成",
  })
  const open = await call("/management-followups", manager, "POST", {
    projectId: project.id,
    teamId,
    sourceId: project.id,
    sourceType: "PROJECT",
    title: "复核阶段目标及参与情况",
    description: "按合同核对服务计划和阶段指标，保持正式来源与待审批记录一致",
    ownerId: w.id,
    dueDate: day(10),
    requestKey: keys(),
  })
  const progress = await call<{
    list: { indicatorId: number; statisticsScope: string; cumulative: string }[]
  }>("/analysis/indicators?pageSize=100", manager)
  const valid = progress.list.filter((row) => indicatorIds.slice(0, 2).includes(row.indicatorId))
  assert.equal(valid.length, 4)
  assert.ok(
    valid.every(
      (row) => row.cumulative === (row.indicatorId === indicatorIds[0] ? "1.00" : "3.00"),
    ),
    "人数及工时正式统计未通过",
  )
  return {
    openFollowup: open.id,
    verifiedProgress: valid,
    projectId: project.id,
    indicatorIds,
    participantId: participant.id,
    tasks,
    waiting,
    scheduled,
    cancelled,
    recurring,
    followup: followup.id,
  }
}

export async function seedResources({ call, people, day }: Fixture) {
  const manager = "project_manager",
    m = people(manager)
  assert.ok(m.orgId)
  const [contractProject] = await db.select().from(s.projects).where(eq(s.projects.code, "DEMO3-1"))
  assert.ok(contractProject)
  const definitions = [
    ["清禾公益基金会", "社会组织", "ENDED"],
    ["晨光社区发展中心", "社区", "AGREED"],
    ["海湾社区图书馆", "事业单位", "CONTACTING"],
    ["向日葵家庭教育中心", "企业", "NEGOTIATING"],
    ["新芽青年志愿服务站", "社会组织", "TO_CONTACT"],
    ["晴川社区协作单位", "社区", "TO_SIGN"],
    ["晴川社区资源条目（待整理）", "社区", "TO_CONTACT"],
  ] as const
  const samples = []
  for (const [index, [name, unitType, status]] of definitions.entries()) {
    const resource = await call("/resources", manager, "POST", {
      name,
      unitType,
      regionCode: "440304",
      ownerOrgId: m.orgId,
      maintainerId: m.id,
      description: "虚构社区资源，提供活动场地、服务协同与资源连接",
      intention: "开展社区互助与志愿者支持",
      serviceFieldCodes: ["社区建设"],
      requestKey: keys(),
    })
    const base = "/resources/" + resource.id
    const contact = await call(base + "/contacts", manager, "POST", {
      name: ["林协调员", "陈负责人", "周老师", "黄联络员"][index % 4],
      position: "项目对接人",
      isPrimary: true,
      status: "ACTIVE",
      note: "虚构联系人，仅供演示",
    })
    const cooperation = await call(base + "/cooperations", manager, "POST", {
      title: name + "·社区服务协作",
      ownerId: m.id,
      status,
      startDate: day(-40),
      endDate: status === "ENDED" ? day(-5) : day(40),
      basis: "共同参与社区服务项目",
      ...(index === 1 ? { projectId: contractProject.id } : {}),
      result: status === "ENDED" ? "合作活动顺利完成" : "",
    })
    await call(base + "/followups", manager, "POST", {
      cooperationId: cooperation.id,
      contactId: contact.id,
      occurredAt: new Date(day(-2) + "T09:00:00+08:00").toISOString(),
      method: "电话",
      content: "核对合作资源与下次活动日程",
      result: index % 2 ? "已确认活动安排" : "等待反馈",
      completed: index % 2 === 1,
      ...(index % 2 ? {} : { nextAction: "确认资源安排", nextOwnerId: m.id, nextDueDate: day(5) }),
    })
    if (status === "ENDED") {
      const [row] = await db
        .select()
        .from(s.resourceCooperations)
        .where(eq(s.resourceCooperations.id, cooperation.id))
      assert.ok(row)
      await call(base + "/cooperations/" + cooperation.id + "/evaluation", manager, "PUT", {
        version: row.version,
        requestKey: keys(),
        feedbackRating: "SATISFIED",
        result: "合作方按计划提供资源支持",
        feedback: "后续继续优化流程衔接",
      })
    }
    samples.push({ id: resource.id, name, status })
  }
  const independent = async (name: string) =>
    call("/resources", manager, "POST", {
      name,
      unitType: "社区",
      regionCode: "440304",
      ownerOrgId: m.orgId,
      maintainerId: m.id,
      description: "无业务关联的虚构资源整理样例",
      requestKey: keys(),
    })
  const oldSource = await independent("蓝湾社区旧联络登记")
  const oldTarget = await independent("蓝湾社区资源主条目")
  const version = async (id: number) =>
    (await db.select().from(s.resources).where(eq(s.resources.id, id)))[0]!.version
  const merge = {
    sourceId: oldSource.id,
    targetId: oldTarget.id,
    sourceVersion: await version(oldSource.id),
    targetVersion: await version(oldTarget.id),
    reason: "核实为同一资源的重复历史档案",
  }
  await call("/resources/merge-preview", "admin", "POST", merge)
  await call("/resources/merge", "admin", "POST", merge)
  await call("/resources/" + oldTarget.id + "/archive", "admin", "POST", {
    version: await version(oldTarget.id),
    reason: "历史合作联系已归档",
  })
  const newSource = await independent("海棠社区备用联络登记")
  const newTarget = await independent("海棠社区资源主条目")
  samples.push(
    { id: newSource.id, name: "海棠社区备用联络登记", status: "TO_CONTACT" },
    { id: newTarget.id, name: "海棠社区资源主条目", status: "TO_CONTACT" },
  )
  return samples
}

/** Keep the existing 15.00 volunteer baseline available for live recreation, and preserve a separate completed history. */
export async function seedManualHistory({ call, people, day }: Fixture) {
  const manager = "project_manager",
    staff = "other_social",
    leader = "leader_b"
  const user = people(staff),
    supervisor = people(leader)
  assert.ok(user.orgId && user.supervisorId === supervisor.id)
  const [project] = await db.select().from(s.projects).where(eq(s.projects.code, "DEMO3-2"))
  assert.ok(project)
  const path = "/service/contract-package-projects/" + project.id
  const indicator = await call(path + "/indicators", manager, "POST", {
    name: "志愿参与累计变更示例",
    unit: "人次",
    definition: "人工填报保留两位小数，有效审批版本累计一次",
    targetValue: "50",
  })
  const version = async () =>
    (
      await db.select().from(s.projectIndicators).where(eq(s.projectIndicators.id, indicator.id))
    )[0]!.version
  await call(path + "/indicators/" + indicator.id + "/allocations", manager, "PUT", {
    version: await version(),
    targets: [{ teamId: user.orgId, targetValue: "50" }],
  })
  await call(path + "/indicators/" + indicator.id + "/activate", manager, "POST", {
    version: await version(),
  })
  const formal = async (expected: string) => {
    const rows = await call<{
      list: { indicatorId: number; statisticsScope: string; cumulative: string }[]
    }>("/analysis/indicators?pageSize=100", manager)
    const matched = rows.list.filter((row) => row.indicatorId === indicator.id)
    assert.equal(matched.length, 2)
    assert.ok(
      matched.every((row) => row.cumulative === expected),
      "人工正式累计不符，预期 " + expected,
    )
    return expected
  }
  const approve = async (businessId: number, type: "SERVICE_SUBMISSION" | "SERVICE_CHANGE") => {
    const [task] = await db
      .select({
        id: s.approvalTasks.id,
        version: s.approvalTasks.version,
        approverId: s.approvalTasks.approverId,
      })
      .from(s.approvalTasks)
      .innerJoin(s.approvalInstances, eq(s.approvalInstances.id, s.approvalTasks.instanceId))
      .where(
        and(
          eq(s.approvalInstances.businessId, businessId),
          eq(s.approvalInstances.businessType, type),
          eq(s.approvalTasks.status, "PENDING"),
        ),
      )
    assert.ok(task && task.approverId === supervisor.id)
    await call("/approvals/tasks/" + task.id + "/approve", leader, "POST", {
      version: task.version,
      comment: "按业务记录独立核实",
    })
  }
  const save = async (actualValue: string, offset: number) => {
    const record = await call("/service/records", staff, "POST", {
      indicatorId: indicator.id,
      teamId: user.orgId,
      actualValue,
      serviceDate: day(offset),
      requestKey: keys(),
      note: "虚构志愿服务记录",
    })
    await call("/service/records/" + record.id + "/submit", staff, "POST", { version: 1 })
    return record
  }
  const initial = await save("15", -7)
  await approve(initial.id, "SERVICE_SUBMISSION")
  const checkpoints = [await formal("15.00")]
  const record = await save("2.37", -4)
  checkpoints.push(await formal("15.00"))
  await approve(record.id, "SERVICE_SUBMISSION")
  checkpoints.push(await formal("17.37"))
  const change = async (operation: "CORRECT" | "DELETE" | "RESTORE", value?: string) => {
    const detail = await call("/service/records/" + record.id, staff)
    const pending = await call(
      "/service/records/" + record.id + "/change-requests",
      staff,
      "POST",
      { version: detail.version, operation, actualValue: value, reason: "虚构档案变更核对过程" },
    )
    return pending.id
  }
  const correction = await change("CORRECT", "4")
  checkpoints.push(await formal("17.37"))
  await approve(correction, "SERVICE_CHANGE")
  checkpoints.push(await formal("19.00"))
  await approve(await change("DELETE"), "SERVICE_CHANGE")
  checkpoints.push(await formal("15.00"))
  await approve(await change("RESTORE"), "SERVICE_CHANGE")
  checkpoints.push(await formal("19.00"))
  return { projectId: project.id, indicatorId: indicator.id, recordId: record.id, checkpoints }
}
