import type { PageResult } from '../../types'
export type ReportKind = 'progress' | 'tasks' | 'approvals' | 'resources'
export type ManagementQuery = Record<string, string | number | undefined>
export type ReportRow = {
    key: string
    href: string
    status: string
    [key: string]: string | number | null
}
export interface ManagementReport extends PageResult<ReportRow> {
    options?: { owners: { id: number; name: string }[]; indicators: { id: number; name: string }[] }
    kind: ReportKind
    title: string
    columns: { key: string; label: string }[]
    groups: { name: string; value: number }[]
    averages: { name: string; samples: number; hours: number | null }[]
    meta: {
        filters: ManagementQuery
        referenceTime: string
        generatedAt: string
        fingerprint: string
        basis: string
        version: string
        total: number
    }
}
export interface DutyItem {
    key: string
    title: string
    detail: string
    href: string
    dueDate: string | null
}
export interface DutyGroup {
    key: string
    title: string
    total: number
    list: DutyItem[]
    error?: string
}
export interface DashboardOverview {
    groups: DutyGroup[]
    events: { key: string; title: string; createdAt: string; href: string }[]
    generatedAt: string
}
export const reportLabels: Record<ReportKind, string> = {
    progress: '项目进度',
    tasks: '任务执行',
    approvals: '审批时效',
    resources: '资源合作',
}
