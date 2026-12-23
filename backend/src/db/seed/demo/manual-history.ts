import assert from "node:assert/strict"
import { db } from "../../index"
import * as s from "../../schema"
import { and, eq } from "drizzle-orm"
import type { Fixture } from "./context"
import { keys } from "./context"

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
