import { http } from '@/api/request'

import type { FeedbackDetail, FeedbackInput } from '@/api/modules/service/feedback-types'
export const feedbackApi = {
    detail: (id: number): Promise<FeedbackDetail> => http.get(`/service/tasks/${id}/feedback`),
    save: (id: number, input: FeedbackInput): Promise<{ id: number; version: number }> =>
        http.put(`/service/tasks/${id}/feedback`, input),
    void: (
        id: number,
        input: { version: number; requestKey: string; reason: string },
    ): Promise<{ id: number; version: number }> =>
        http.post(`/service/tasks/${id}/feedback/void`, input),
}
