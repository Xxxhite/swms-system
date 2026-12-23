import { http } from '@/api/request'
import type { PageResult } from '@/api/types'
import { queryParams, type BusinessQuery } from '@/api/modules/service/contract-package-types'
import {
    type ServiceRecord,
    type ServiceRecordInput,
    type Progress,
} from '@/api/modules/service/service-record-types'
/** 服务档案接口：提交后数量通过变更申请维护，普通保存仅用于草稿。 */
export const serviceRecordApi = {
    context: (): Promise<{
        fixedProject: boolean
        projects: Array<{ id: number; name: string }>
        slots: Array<{
            projectId: number
            projectName: string
            indicatorId: number
            indicatorName: string
            unit: string
            teamId: number
            teamName: string
        }>
    }> => http.get('/service/reporting-context'),
    withdrawSubmission: (id: number) => http.post(`/service/records/${id}/withdraw`),
    progress: (q: BusinessQuery): Promise<PageResult<Progress>> =>
        http.get('/service/indicator-progress', queryParams(q)),
    list: (q: BusinessQuery): Promise<PageResult<ServiceRecord>> =>
        http.get('/service/records', queryParams(q)),
    detail: (id: number): Promise<ServiceRecord> => http.get(`/service/records/${id}`),
    save: (body: ServiceRecordInput, row?: ServiceRecord) =>
        row
            ? http.put(`/service/records/${row.id}`, { ...body, version: row.version })
            : http.post('/service/records', body),
    submit: (r: ServiceRecord) =>
        http.post(`/service/records/${r.id}/submit`, { version: r.version }),
    remove: (r: ServiceRecord) => http.delete(`/service/records/${r.id}`, { version: r.version }),
    change: (
        r: ServiceRecord,
        body: { operation: string; actualValue?: string; note?: string; reason: string },
    ) =>
        http.post(`/service/records/${r.id}/change-requests`, {
            ...body,
            version: r.version,
        }),
    withdraw: (id: number) => http.post(`/service/record-change-requests/${id}/withdraw`),
}
