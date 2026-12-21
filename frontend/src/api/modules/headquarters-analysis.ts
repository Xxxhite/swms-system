import { http } from '@/api/request'
export interface HeadquartersReportQuery {
    keyword?: string
    sourceId?: number
    regionCode?: string
    serviceFieldCode?: string
    objectCode?: string
    brandCode?: string
    signerId?: number
    signedFrom?: string
    signedTo?: string
}
export type HeadquartersReportTotal = {
    count: number
    amount: string | null
    amountKnown: number | null
}
export type HeadquartersReportGroup = HeadquartersReportTotal & { key: string; name: string }
export interface HeadquartersDistribution {
    total: HeadquartersReportTotal
    signed: HeadquartersReportTotal
    signedUnknown: number
    maySeeAmount: boolean
    groups: Record<
        'sources' | 'districts' | 'fields' | 'objects' | 'brands' | 'signers' | 'signedMonths',
        HeadquartersReportGroup[]
    >
}
type OutcomeBase = {
    id: number
    name: string
    unit: string
    projectId: number
    projectName: string
    standardId: number | null
    standardName: string | null
}
export interface HeadquartersOutcomeReport {
    quantitative: (OutcomeBase & {
        target: string
        completed: string
        facts: number
        shortfall: string
        rate: string
    })[]
    qualitative: (OutcomeBase & { criterion: string; facts: number })[]
    unconfigured: OutcomeBase[]
}
export type HeadquartersRiskRow = {
    id: number
    name: string
    code: string
    status: string | null
    contract: string | null
    settlement: string | null
    differenceReason: string | null
    receivable: string | null
    paid: string
    receivedInPeriod: string | null
    balance: string | null
    overdue: string
    pendingDates: number
    overpaid: boolean
    rate: string | null
    installments: {
        id: number
        name: string
        dueDate: string | null
        amount: string
        paid: string
        overdueDays: number | null
        overdueBalance: string
        settledDeltaDays: number | null
    }[]
}
export interface HeadquartersRiskReport {
    asOf: string
    rows: HeadquartersRiskRow[]
}
type HeadquartersFollowupInput = {
    projectId: number
    sourceKind: 'OUTCOME' | 'RECEIVABLE'
    sourceId: number
    ownerId: number
    title: string
    notes: string
    dueDate: string
    requestKey: string
}
export interface HeadquartersFollowup {
    id: number
    projectId: number
    projectName: string
    title: string
    notes: string
    sourceKind: 'OUTCOME' | 'RECEIVABLE'
    sourceId: number
    ownerId: number
    ownerName: string
    dueDate: string
    result: string | null
    completedAt: string | null
    version: number
}
export const headquartersAnalysisApi = {
    followups: (filters: { mine?: boolean; open?: boolean }): Promise<HeadquartersFollowup[]> =>
        http.get('/analysis/headquarters/followups', filters),
    followupCandidates: (id: number, financial: boolean): Promise<{ id: number; name: string }[]> =>
        http.get('/analysis/headquarters/followups/candidates/' + id, { financial }),
    createFollowup: (body: HeadquartersFollowupInput): Promise<unknown> =>
        http.post('/analysis/headquarters/followups', body),
    completeFollowup: (id: number, body: { version: number; result: string }): Promise<unknown> =>
        http.post('/analysis/headquarters/followups/' + id + '/complete', body),
    receivableRisk: (
        query: HeadquartersReportQuery & { receivedFrom?: string; receivedTo?: string },
    ): Promise<HeadquartersRiskReport> =>
        http.get('/analysis/headquarters/receivable-risk', { ...query }),
    outcomeDeviation: (
        query: HeadquartersReportQuery & {
            serviceFrom?: string
            serviceTo?: string
            managerId?: number
        },
    ): Promise<HeadquartersOutcomeReport> =>
        http.get('/analysis/headquarters/outcome-deviation', { ...query }),
    distribution: (query: HeadquartersReportQuery): Promise<HeadquartersDistribution> =>
        http.get('/analysis/headquarters/distribution', { ...query }),
}
