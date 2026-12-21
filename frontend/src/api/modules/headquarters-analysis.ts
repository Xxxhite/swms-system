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
export const headquartersAnalysisApi = {
    distribution: (query: HeadquartersReportQuery): Promise<HeadquartersDistribution> =>
        http.get('/analysis/headquarters/distribution', { ...query }),
}
