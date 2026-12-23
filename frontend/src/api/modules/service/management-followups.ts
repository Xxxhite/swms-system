import { http } from '@/api/request'

import type { PageResult } from '@/api/types'
import type {
    ManagementQuery,
    Followup,
    FollowupInput,
    ManagementCandidates,
} from '@/api/modules/service/management-types'
export const managementApi = {
    list: (query: ManagementQuery): Promise<PageResult<Followup>> =>
        http.get('/management-followups', query),
    candidates: (): Promise<ManagementCandidates> => http.get('/management-followups/candidates'),
    detail: (id: number): Promise<Followup> => http.get(`/management-followups/${id}`),
    create: (input: FollowupInput): Promise<{ id: number }> =>
        http.post('/management-followups', input),
    update: (
        id: number,
        input: Pick<
            FollowupInput,
            'title' | 'description' | 'ownerId' | 'dueDate' | 'requestKey'
        > & { version: number; reason: string },
    ): Promise<{ id: number }> => http.put(`/management-followups/${id}`, input),
    transition: (
        id: number,
        input: {
            action: 'START' | 'NOTE' | 'COMPLETE' | 'REOPEN'
            note: string
            version: number
            requestKey: string
        },
    ): Promise<{ id: number }> => http.post(`/management-followups/${id}/transition`, input),
}
