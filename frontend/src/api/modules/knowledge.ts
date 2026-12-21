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
export interface KnowledgeReviewRequest {
    id: number
    kind: 'CATEGORY_RENAME' | 'CATEGORY_REMOVE' | 'DOCUMENT_PUBLISH' | 'DOCUMENT_REMOVE'
    originalLabel: string
    proposedName: string | null
    proposedDescription: string | null
    reason: string
    status: 'PENDING' | 'APPROVED' | 'RETURNED'
    decisionReason: string | null
    reviewerId: number
}

export interface PublishedKnowledge {
    id: number
    revision: number
    versionId: number
    title: string
    summary: string
    serviceField: string
    audience: string
    fileName: string | null
}
export type KnowledgeDownloadEvent = {
    id: number
    revision: number
    fileName: string
    actorId: number
    occurredAt: string
    review: number | null
}

export function saveKnowledgeAttachment(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export const knowledgeApi = {
    findPublished: (params: {
        q?: string
        categoryId?: number
        page: number
        limit: number
    }): Promise<{ items: PublishedKnowledge[]; total: number }> =>
        http.get('/knowledge/documents', params),
    publishedDetail: (
        id: number,
    ): Promise<
        PublishedKnowledge & {
            body: string
            sourceNote: string
            categories: { id: number; name: string }[]
        }
    > => http.get('/knowledge/documents/' + id),
    downloadPublished: (id: number) => http.download('/knowledge/documents/' + id + '/download'),
    downloadReview: (id: number) => http.download('/knowledge/requests/' + id + '/download'),
    downloadHistory: (id: number): Promise<KnowledgeDownloadEvent[]> =>
        http.get('/knowledge/drafts/' + id + '/download-history'),

    requests: (): Promise<KnowledgeReviewRequest[]> => http.get('/knowledge/requests'),
    requestCategory: (
        id: number,
        input: {
            version: number
            reason: string
            kind: 'CATEGORY_RENAME' | 'CATEGORY_REMOVE'
            name?: string
        },
    ) => http.post('/knowledge/categories/' + id + '/request', input),
    requestDraft: (
        id: number,
        input: {
            version: number
            reason: string
            kind: 'DOCUMENT_PUBLISH' | 'DOCUMENT_REMOVE'
            revisionId?: number
        },
    ) => http.post('/knowledge/drafts/' + id + '/request', input),
    reviewDetails: (
        id: number,
    ): Promise<(Omit<KnowledgeVersion, 'categories'> & { categories: string[] }) | null> =>
        http.get('/knowledge/requests/' + id + '/details'),
    decide: (id: number, status: 'APPROVED' | 'RETURNED', note?: string) =>
        http.post('/knowledge/requests/' + id + '/decision', { status, note }),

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
