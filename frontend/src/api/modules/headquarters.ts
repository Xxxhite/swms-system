import { http } from '@/api/request'
import type { PageResult } from '@/api/types'

export interface HeadquartersRow {
    id: number
    code: string
    name: string
    category: 'HEADQUARTERS' | 'FUND'
    orgName: string | null
    directorName: string | null
    managerName: string | null
    districtName: string | null
    startDate: string | null
    endDate: string | null
    status: string | null
}

export interface HeadquartersQuery {
    page: number
    pageSize: number
    keyword?: string
    category?: HeadquartersRow['category']
    owner?: string
    regionCode?: string | null
    status?: string
    dateFrom?: string
    dateTo?: string
}

export const headquartersApi = {
    list: (query: HeadquartersQuery): Promise<PageResult<HeadquartersRow>> =>
        http.get('/headquarters/projects', { ...query }),
}
