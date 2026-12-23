import assert from "node:assert/strict"
import { db } from "../../index"
import * as s from "../../schema"
import { eq } from "drizzle-orm"
import type { Fixture } from "./context"
import { pdf } from "./pdf"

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
