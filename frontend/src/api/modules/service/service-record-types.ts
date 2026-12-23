import type { OutcomeSource, OutcomeDecision } from './outcome-types'

export interface ServiceRecordInput {
    indicatorId: number
    teamId: number
    month?: string
    serviceDate: string
    requestKey?: string
    actualValue: string
    note?: string
}
export interface ApprovalInstance {
    id: number
    applicantId: number
    status: string
    businessSnapshot: Record<string, unknown>
    outcome?: {
        snapshotId: number
        source: OutcomeSource
        review: { value: string; mode: string; decisions: OutcomeDecision[]; reason: string } | null
    }
    workflowSnapshot: unknown
    tasks?: ApprovalTask[]
    records?: Array<{
        id: number
        action: string
        comment: string | null
        createdAt: string
        actorId: number
        actorName?: string
    }>
}
export interface ApprovalTask {
    taskTitle?: string
    applicantName?: string
    unit?: string
    createdAt: string
    id: number
    instanceId: number
    approverId: number
    canDecide?: boolean
    status: string
    version: number
    instance?: ApprovalInstance
}
export interface ServiceRecord extends Omit<ServiceRecordInput, 'serviceDate'> {
    outcome?: {
        taskId: number
        outcomeId: number
        snapshotId: number | null
        sourceChanged: boolean
    } | null
    serviceDate: string | null
    createdAt: string
    legacyReportId?: number | null
    submissions?: ApprovalInstance[]
    canMaintain: boolean
    /** 当前成员归属有效或具备项目管理关系，可提交 */
    canSubmit: boolean
    /** 当前成员归属有效或具备项目管理关系，可申请变更 */
    canChange: boolean
    id: number
    status: 'DRAFT' | 'IN_REVIEW' | 'REJECTED' | 'SUBMITTED' | 'VOID'
    version: number
    submittedAt: string | null
    projectId: number
    projectName: string
    indicatorName: string
    teamName: string
    unit: string
    changes: Array<{
        id: number
        operation: string
        reason: string
        pendingReportId: number | null
        instance: ApprovalInstance
    }>
}
export interface Progress {
    canReport?: boolean
    projectId: number
    projectName: string
    indicatorId: number
    indicatorName: string
    unit: string
    definition: string
    teamId: number | null
    teamName: string
    statisticsScope: 'PROJECT' | 'TEAM' | 'SELF'
    targetValue: string
    monthlyValue: string
    cumulative: string
    completionRate: number | null
    warningLevel: 'green' | 'yellow' | 'orange' | 'red' | null
    overdue: boolean
    notStarted: boolean
    endDate: string
    asOfDate: string
    month: string
    calculationNote: string
}
