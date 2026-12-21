import { http } from '@/api/request'
export interface KnowledgeCategory {
    id: number
    name: string
    description: string
    ownerOrgId: number
    orgName: string
    version: number
}
export interface KnowledgeDraft {
    id: number
    version: number
    archivedAt: string | null
    publishedVersionId: number | null
    latest: {
        id: number
        title: string
        status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'RETURNED'
        revision: number
        fileName: string | null
    }
}
export type KnowledgeVersion = KnowledgeDraft['latest'] & {
    summary: string
    body: string
    keywords: string
    serviceField: string
    audience: string
    sourceNote: string
    categories: { id: number; name: string }[]
}
export interface KnowledgeDraftDetail extends Omit<KnowledgeDraft, 'latest'> {
    ownerOrgId: number
    versions: KnowledgeVersion[]
}
export const knowledgeApi = {
    drafts: (): Promise<KnowledgeDraft[]> => http.get('/knowledge/drafts'),
    draft: (id: number): Promise<KnowledgeDraftDetail> => http.get('/knowledge/drafts/' + id),
    saveDraft: (
        body: FormData,
        id?: number,
    ): Promise<{ id: number; version: number; revision: number; revisionId: number }> =>
        http.post(id === undefined ? '/knowledge/drafts' : '/knowledge/drafts/' + id, body, {
            timeout: 60000,
        }),
    categories: (): Promise<KnowledgeCategory[]> => http.get('/knowledge/categories'),
    createCategory: (input: { name: string; description: string }): Promise<{ id: number }> =>
        http.post('/knowledge/categories', input),
}
