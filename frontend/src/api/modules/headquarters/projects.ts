import { http } from '@/api/request'
import type { PageResult } from '@/api/types'

import type {
    HeadquartersRow,
    HeadquartersQuery,
    HeadquartersDraft,
    HeadquartersMembershipInput,
    HeadquartersMembers,
    HeadquartersDimensionOptions,
    HeadquartersDimensions,
    HeadquartersPlanDraft,
    HeadquartersPlanDetails,
    HeadquartersMetric,
    HeadquartersTargetInput,
    HeadquartersMetrics,
    OutcomeReviewState,
    OutcomeReviewTask,
    HeadquartersOutcomes,
    HeadquartersAllocationRow,
    HeadquartersChangeRow,
    HeadquartersChanges,
    HeadquartersChangeInput,
    HeadquartersMaterials,
    HeadquartersAssessments,
    HeadquartersClosure,
    HeadquartersTermination,
    HeadquartersDispositionTask,
    HeadquartersInstallmentInput,
    HeadquartersInstallments,
    ReceiptInput,
    HeadquartersReceipt,
    HeadquartersReceiptReview,
} from './types'
export type * from './types'

export const headquartersApi = {
    partnerOptions: (keyword?: string): Promise<{ id: number; name: string; region: string }[]> =>
        http.get('/headquarters/projects/partner-options', { keyword }),
    confirmInstallmentDate: (
        id: number,
        input: { version: number; installmentId: number; dueDate: string },
    ): Promise<unknown> => http.patch('/headquarters/projects/' + id + '/installments/date', input),
    receipts: (id: number): Promise<HeadquartersReceipt[]> =>
        http.get('/headquarters/projects/' + id + '/receipts'),
    receiptReviewers: (id: number, originalId?: number): Promise<{ id: number; name: string }[]> =>
        http.get('/headquarters/projects/' + id + '/receipt-reviewers', { originalId }),
    recordReceipt: (id: number, input: ReceiptInput): Promise<unknown> =>
        http.post('/headquarters/projects/' + id + '/receipts', input),
    correctReceipt: (
        id: number,
        input: ReceiptInput & { originalId: number; reason: string; reviewerId: number },
    ): Promise<unknown> =>
        http.post('/headquarters/projects/' + id + '/receipts/correction', input),
    receiptReviews: (): Promise<HeadquartersReceiptReview[]> =>
        http.get('/headquarters/projects/receipt-reviews'),
    decideReceipt: (
        receiptId: number,
        decision: 'APPROVE' | 'RETURN',
        comment: string,
    ): Promise<unknown> =>
        http.post('/headquarters/projects/receipt-reviews/decision', {
            receiptId,
            decision,
            comment,
        }),
    installments: (id: number): Promise<HeadquartersInstallments> =>
        http.get('/headquarters/projects/' + id + '/installments'),
    saveInstallments: (
        id: number,
        input: { version: number; rows: HeadquartersInstallmentInput[] },
    ): Promise<unknown> => http.put('/headquarters/projects/' + id + '/installments', input),

    termination: (id: number): Promise<HeadquartersTermination> =>
        http.get('/headquarters/projects/' + id + '/termination'),
    submitTermination: (
        id: number,
        body: { version: number; reviewerId: number; reason: string },
    ): Promise<unknown> => http.post('/headquarters/projects/' + id + '/termination', body),
    dispositionReviews: (kind: 'CLOSURE' | 'TERMINATION'): Promise<HeadquartersDispositionTask[]> =>
        http.get('/headquarters/disposition-reviews', { kind }),
    decideDisposition: (
        id: number,
        body: {
            kind: 'CLOSURE' | 'TERMINATION'
            decision: 'APPROVED' | 'RETURNED'
            reason?: string
        },
    ): Promise<unknown> => http.post('/headquarters/disposition-reviews/' + id + '/decision', body),

    closure: (id: number): Promise<HeadquartersClosure> =>
        http.get('/headquarters/projects/' + id + '/closure'),
    submitClosure: (
        id: number,
        input: {
            version: number
            reviewerId: number
            report: string
            actualDate: string
            actualAmount: string
            allocation?: HeadquartersAllocationRow[]
            differenceReason: string
            shortfallReason: string
        },
    ): Promise<unknown> => http.post('/headquarters/projects/' + id + '/closure', input),

    assessments: (id: number): Promise<HeadquartersAssessments> =>
        http.get('/headquarters/projects/' + id + '/evaluations'),
    recordAssessment: (
        id: number,
        input: {
            phase: 'MIDTERM' | 'CLOSURE'
            subject: string
            assessmentDate: string
            conclusion: string
            notes?: string
            materialFileId?: number
        },
    ): Promise<unknown> => http.post('/headquarters/projects/' + id + '/evaluations', input),
    downloadAssessment: (id: number, evaluationId: number): Promise<Blob> =>
        http.download('/headquarters/projects/' + id + '/evaluations/' + evaluationId + '/file'),

    materials: (id: number): Promise<HeadquartersMaterials> =>
        http.get('/headquarters/projects/' + id + '/materials'),
    addMaterial: (
        id: number,
        input: { name: string; required: boolean; responsibleId: number },
    ): Promise<unknown> => http.post('/headquarters/projects/' + id + '/materials', input),
    uploadMaterial: (id: number, itemId: number, file: File): Promise<unknown> => {
        const form = new FormData()
        form.append('file', file)
        return http.post('/headquarters/projects/' + id + '/materials/' + itemId + '/file', form, {
            timeout: 60000,
        })
    },
    downloadMaterial: (id: number, itemId: number): Promise<Blob> =>
        http.download('/headquarters/projects/' + id + '/materials/' + itemId + '/file'),
    checkMaterial: (
        id: number,
        itemId: number,
        input: { revision: number; decision: 'ACCEPTED' | 'RETURNED'; reason?: string },
    ): Promise<unknown> =>
        http.post('/headquarters/projects/' + id + '/materials/' + itemId + '/check', input),

    changes: (id: number): Promise<HeadquartersChanges> =>
        http.get('/headquarters/projects/' + id + '/changes'),
    requestChange: (
        id: number,
        body: HeadquartersChangeInput & { version: number; reviewerId: number; reason: string },
    ): Promise<unknown> => http.post('/headquarters/projects/' + id + '/changes', body),
    changeReviews: (): Promise<HeadquartersChangeRow[]> => http.get('/headquarters/change-reviews'),
    decideChange: (
        id: number,
        decision: 'APPROVED' | 'RETURNED',
        reason?: string,
    ): Promise<unknown> =>
        http.post('/headquarters/change-reviews/' + id + '/decision', { decision, reason }),

    outcomeReview: (id: number, outcomeId: number): Promise<OutcomeReviewState> =>
        http.get('/headquarters/projects/' + id + '/outcomes/' + outcomeId + '/review'),
    submitOutcome: (
        id: number,
        outcomeId: number,
        version: number,
        reviewerId: number,
    ): Promise<unknown> =>
        http.post('/headquarters/projects/' + id + '/outcomes/' + outcomeId + '/submit', {
            version,
            reviewerId,
        }),
    updateOutcome: (
        id: number,
        outcomeId: number,
        payload: {
            version: number
            serviceDate: string
            sourceDescription: string
            quantity?: string
            description?: string
        },
    ): Promise<unknown> =>
        http.patch('/headquarters/projects/' + id + '/outcomes/' + outcomeId, payload),
    outcomeReviews: (): Promise<OutcomeReviewTask[]> => http.get('/headquarters/outcome-reviews'),
    decideOutcome: (
        id: number,
        decision: 'CONFIRMED' | 'RETURNED',
        reason?: string,
    ): Promise<unknown> =>
        http.post('/headquarters/outcome-reviews/' + id + '/decision', { decision, reason }),

    start: (id: number, version: number): Promise<{ version: number }> =>
        http.post('/headquarters/projects/' + id + '/start', { version }),
    outcomes: (id: number): Promise<HeadquartersOutcomes> =>
        http.get('/headquarters/projects/' + id + '/outcomes'),
    correctOutcome: (
        id: number,
        outcomeId: number,
        version: number,
        reason: string,
    ): Promise<{ id: number }> =>
        http.post('/headquarters/projects/' + id + '/outcomes/' + outcomeId + '/correction', {
            version,
            reason,
        }),
    createOutcome: (
        id: number,
        input: {
            metricId: number
            serviceDate: string
            sourceDescription: string
            requestKey: string
            sourceKey: string
            quantity?: string
            description?: string
        },
    ): Promise<{ id: number }> => http.post('/headquarters/projects/' + id + '/outcomes', input),

    metrics: (id: number): Promise<HeadquartersMetrics> =>
        http.get('/headquarters/projects/' + id + '/metrics'),
    saveMetricTarget: (
        id: number,
        metricId: number,
        input: HeadquartersTargetInput & { version: number },
    ): Promise<{ version: number }> =>
        http.put('/headquarters/projects/' + id + '/metrics/' + metricId + '/target', input),
    saveMetric: (
        id: number,
        input: HeadquartersMetric & { version: number },
    ): Promise<{ version: number }> => http.put('/headquarters/projects/' + id + '/metrics', input),

    plan: (id: number): Promise<HeadquartersPlanDetails> =>
        http.get('/headquarters/projects/' + id + '/plan'),
    savePlan: (
        id: number,
        input: HeadquartersPlanDraft,
    ): Promise<{ id: number; version: number }> =>
        http.put('/headquarters/projects/' + id + '/plan', input),
    confirmPlan: (
        id: number,
        version: number,
    ): Promise<{ id: number; version: number; confirmedAt: string }> =>
        http.post('/headquarters/projects/' + id + '/plan/confirm', { version }),
    dimensionOptions: (): Promise<HeadquartersDimensionOptions> =>
        http.get('/headquarters/projects/dimension-options'),
    dimensions: (id: number): Promise<HeadquartersDimensions> =>
        http.get('/headquarters/projects/' + id + '/dimensions'),
    updateDimensions: (
        id: number,
        input: Omit<HeadquartersDimensions, 'id'>,
    ): Promise<{ id: number; version: number }> =>
        http.put('/headquarters/projects/' + id + '/dimensions', input),
    members: (id: number): Promise<HeadquartersMembers> =>
        http.get('/headquarters/projects/' + id + '/members'),
    updateMembers: (
        id: number,
        input: HeadquartersMembershipInput,
    ): Promise<{ id: number; version: number }> =>
        http.put('/headquarters/projects/' + id + '/members', input),
    draft: (
        id: number,
    ): Promise<
        HeadquartersDraft & { id: number; code: string; version: number; partnerLinked: boolean }
    > => http.get('/headquarters/projects/' + id),
    createDraft: (
        draft: HeadquartersDraft,
    ): Promise<{ id: number; code: string; version: number }> =>
        http.post('/headquarters/projects', draft),
    updateDraft: (
        id: number,
        draft: HeadquartersDraft & { version: number },
    ): Promise<{ id: number; version: number }> =>
        http.patch('/headquarters/projects/' + id, draft),
    list: (query: HeadquartersQuery): Promise<PageResult<HeadquartersRow>> =>
        http.get('/headquarters/projects', { ...query }),
}
