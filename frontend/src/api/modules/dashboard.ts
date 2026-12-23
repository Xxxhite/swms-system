import { http } from '@/api/request'

import type { DashboardOverview } from '@/api/modules/service/management-report-types'
export const dashboardApi = {
    overview: (): Promise<DashboardOverview> => http.get('/dashboard/overview'),
}
