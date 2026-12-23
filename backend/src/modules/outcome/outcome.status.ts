import type { BusinessState } from "@/modules/contract-package/contract-package.repository"
import type { OutcomeSource } from "@/db/schema/outcome"
import { isDeepStrictEqual } from "node:util"
import { taskState } from "@/modules/service-task/service-task-calendar"
// 普通登记共用来源版本。其他指标重提时，只比较本指标实际使用的依据。
function indicatorBasis(source: OutcomeSource, id: number) {
  const item = source.registration?.indicators.find((i) => i.indicatorId === id)
  const rule = source.rules.find((r) => r.indicatorId === id)
  if (!item || !rule) return null
  return {
    taskVersion: source.taskVersion,
    startedAt: source.startedAt,
    endedAt: source.endedAt,
    state: source.state,
    evidence: source.evidence.map((file) => file.id).sort((a, b) => a - b),
    rule,
    value: item.value,
    people: [...item.participantIds].sort((a, b) => a - b),
    intervals: item.intervals.map((i) => [i.userId, i.startAt, i.endAt]).sort(),
    // 人工核定依赖服务总结；自动统计按该指标的原始登记计算。
    summary: rule.mode === "MANUAL" ? source.summary : undefined,
  }
}

export function outcomeTaskState(data: BusinessState, taskId: number, now = new Date()) {
  const staleIndicatorIds: number[] = []
  const task = data.scheduling.tasks.find((t) => t.id === taskId)!,
    session = data.executions.sessions.find((s) => s.taskId === taskId),
    outcome = data.outcomes.outcomes.find((o) => o.taskId === taskId)
  if (!session)
    return {
      ...taskState(task.status === "CANCELED"),
      staleIndicatorIds,
      sourceChanged: false,
      ...(task.executionMode === "SIMPLE"
        ? {
            registrationState:
              task.status === "CANCELED"
                ? "CANCELED"
                : task.startAt > now
                  ? "SCHEDULED"
                  : "TO_REGISTER",
          }
        : {}),
    }
  const required = session.snapshot.indicators.length || 1
  let approved = 0,
    pending = 0,
    rejected = 0,
    sourceChanged = false
  if (session.snapshot.indicators.length)
    for (const indicator of session.snapshot.indicators) {
      const link = data.outcomes.links.find(
          (l) => l.taskId === taskId && l.indicatorId === indicator.indicatorId,
        ),
        report = data.reports.find((r) => r.id === link?.recordId),
        review = data.outcomes.reviews.find((r) => r.id === link?.effectiveReviewId),
        snapshot = data.outcomes.snapshots.find((s) => s.id === review?.snapshotId)
      let fresh =
        snapshot?.sourceVersion === session.sourceVersion &&
        snapshot.data.taskVersion === task.version
      if (!fresh && snapshot && session.registration && task.executionMode === "SIMPLE") {
        const draft = data.outcomes.snapshots.find((s) => s.id === link?.draftSnapshotId)
        if (
          draft?.sourceVersion === session.sourceVersion &&
          draft.data.taskVersion === task.version
        ) {
          const prior = indicatorBasis(snapshot.data, indicator.indicatorId)
          fresh =
            prior !== null &&
            isDeepStrictEqual(prior, indicatorBasis(draft.data, indicator.indicatorId))
        }
      }
      if (report?.status === "SUBMITTED" && fresh) approved++
      if (report?.status === "SUBMITTED" && !fresh) staleIndicatorIds.push(indicator.indicatorId)
      if (snapshot && !fresh) sourceChanged = true
      if (
        report?.status === "IN_REVIEW" ||
        data.changes.some((c) => c.pendingReportId === report?.id)
      )
        pending++
      if (report?.status === "REJECTED") rejected++
    }
  else if (outcome) {
    const snapshot = data.outcomes.snapshots.find(
      (s) => s.id === outcome.effectiveSummarySnapshotId,
    )
    if (
      snapshot?.sourceVersion === session.sourceVersion &&
      snapshot.data.taskVersion === task.version
    )
      approved = 1
    if (snapshot && !approved) sourceChanged = true
    pending = outcome.summaryStatus === "IN_REVIEW" ? 1 : 0
    rejected = outcome.summaryStatus === "REJECTED" && !approved ? 1 : 0
  }
  return {
    ...taskState(task.status === "CANCELED", {
      started: true,
      ended: session.status !== "IN_PROGRESS",
      required,
      approved,
      pending,
      rejected,
    }),
    sourceChanged,
    staleIndicatorIds,
    ...(task.executionMode === "SIMPLE"
      ? {
          registrationState:
            task.status === "CANCELED"
              ? "CANCELED"
              : pending
                ? "IN_REVIEW"
                : rejected
                  ? "REJECTED"
                  : approved === required
                    ? "COMPLETED"
                    : sourceChanged
                      ? "NEEDS_CORRECTION"
                      : "TO_SUBMIT",
        }
      : {}),
  }
}

export function registrationPriority(state: string | undefined, overdue: boolean) {
  switch (state) {
    case "REJECTED":
      return 1
    case "NEEDS_CORRECTION":
      return 2
    case "TO_SUBMIT":
      return 3
    case "TO_REGISTER":
      return overdue ? 3 : 4
    default:
      return 0
  }
}
