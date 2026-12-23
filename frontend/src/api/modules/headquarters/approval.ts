import { http } from '@/api/request'
import type { PageResult } from '@/api/types'

export interface InitiationSnapshot {
    code: string
    projectName: string
    category: 'HEADQUARTERS' | 'FUND'
    signingEntity: string | null
    partnerNameSnapshot: string | null
    districtCode: string | null
    districtName?: string | null
    startDate: string | null
    endDate: string | null
    purpose: string | null
    contractAmount?: string | null
}
export interface InitiationHistory {
    round: number
    status: 'IN_REVIEW' | 'APPROVED' | 'REJECTED'
    submittedAt: string
    decidedAt: string | null
    applicantName: string
    approverName: string
    comment: string | null
    snapshot: InitiationSnapshot
}
export type InitiationTaskStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export interface InitiationTask extends Omit<InitiationHistory, 'status' | 'approverName'> {
    id: number
    version: number
    status: InitiationTaskStatus
}

export const headquartersApprovalApi = {
    candidates: (id: number): Promise<{ version: number; list: { id: number; name: string }[] }> =>
        http.get('/headquarters/projects/' + id + '/approvers'),
    submit: (id: number, approverId: number, version: number): Promise<{ round: number }> =>
        http.post('/headquarters/projects/' + id + '/submit', { approverId, version }),
    history: (id: number): Promise<InitiationHistory[]> =>
        http.get('/headquarters/projects/' + id + '/initiation-history'),
    tasks: (page: number, status: InitiationTaskStatus): Promise<PageResult<InitiationTask>> =>
        http.get('/headquarters/approvals', { page, status }),
    decide: (
        id: number,
        version: number,
        approved: boolean,
        comment: string,
    ): Promise<{ id: number }> =>
        http.post('/headquarters/approvals/' + id + (approved ? '/approve' : '/reject'), {
            version,
            comment,
        }),
}
