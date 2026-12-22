import { headquartersAnalysisApi } from '@/api/modules/headquarters/analysis'
export async function downloadHeadquarters(
    kind: 'distribution' | 'outcomes' | 'risk',
    query: Record<string, unknown>,
) {
    try {
        const blob = await headquartersAnalysisApi.exportReport(kind, query)
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'headquarters-' + kind + '.xlsx'
        document.body.append(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
        /* 请求层提示 */
    }
}
