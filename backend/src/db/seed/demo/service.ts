import assert from "node:assert/strict"
import { db } from "../../index"
import * as s from "../../schema"
import { and, eq } from "drizzle-orm"
import type { Fixture } from "./context"
import { keys } from "./context"
import { pdf } from "./pdf"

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
