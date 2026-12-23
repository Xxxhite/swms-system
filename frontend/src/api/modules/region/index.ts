import { http } from '@/api/request'

import type { RegionNode, RegionPathItem } from '@/api/modules/region/types'
let cached: Promise<{ dataVersion: string; tree: RegionNode[] }> | undefined
export const regionApi = {
    tree: () => {
        if (!cached)
            cached = http
                .get<{ dataVersion: string; tree: RegionNode[] }>('/regions/tree')
                .catch((error) => {
                    cached = undefined
                    throw error
                })
        return cached
    },
    path: (code: string) => http.get<RegionPathItem[]>(`/regions/${encodeURIComponent(code)}`),
}
