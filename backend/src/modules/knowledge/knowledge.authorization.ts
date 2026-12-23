import { type Actor } from "@/utils/authorization"
import {
  knowledgeCategoryMaintain,
  knowledgeDocumentMaintain,
  knowledgeReview,
} from "./knowledge-permissions"

export function knowledgeOrgIds(actor: Actor) {
  const extra = [knowledgeCategoryMaintain, knowledgeDocumentMaintain, knowledgeReview].some(
    (code) => actor.profile.permissions.includes(code),
  )
    ? actor.profile.managedOrgIds
    : []
  return [...new Set([...(actor.user.orgId ? [actor.user.orgId] : []), ...extra])]
}
