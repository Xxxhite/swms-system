import { saveDownload } from '@/utils/download'
import { headquartersAnalysisApi } from '@/api/modules/headquarters/analysis'
export async function downloadHeadquarters(
    kind: 'distribution' | 'outcomes' | 'risk',
    query: Record<string, unknown>,
) {
    try {
        const blob = await headquartersAnalysisApi.exportReport(kind, query)
        saveDownload(blob, 'headquarters-' + kind + '.xlsx')
    } catch {
        /* 请求层提示 */
    }
}
