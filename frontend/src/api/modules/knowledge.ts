import { http } from '@/api/request'
export interface KnowledgeCategory {
    id: number
    name: string
    description: string
    ownerOrgId: number
    orgName: string
    version: number
}
export const knowledgeApi = {
    categories: (): Promise<KnowledgeCategory[]> => http.get('/knowledge/categories'),
    createCategory: (input: { name: string; description: string }): Promise<{ id: number }> =>
        http.post('/knowledge/categories', input),
}
