import assert from "node:assert/strict"
import { db } from "../../index"
import * as s from "../../schema"
import { eq } from "drizzle-orm"
import type { Fixture } from "./context"
import { keys } from "./context"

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
