import { http } from '@/api/request'
import type { PageResult } from '@/api/types'
import { queryParams, type BusinessQuery } from '@/api/modules/service/contract-package-types'
import {
    type ApprovalTask,
    type ApprovalInstance,
} from '@/api/modules/service/service-record-types'
/** 审批接口只发送当前任务版本及意见，实际审批人由服务端确认。 */
export const approvalApi = {
    tasks: (q: BusinessQuery): Promise<PageResult<ApprovalTask>> =>
        http.get('/approvals/tasks', queryParams(q)),
    detail: (id: number): Promise<ApprovalInstance> => http.get(`/approvals/instances/${id}`),
    decide: (
        t: ApprovalTask,
        approved: boolean,
        comment: string,
        outcome?: {
            decisions: import('@/api/modules/service/outcome-types').OutcomeDecision[]
            previewToken: string
        },
    ) =>
        http.post(`/approvals/tasks/${t.id}/${approved ? 'approve' : 'reject'}`, {
            version: t.version,
            comment,
            ...outcome,
        }),
}
