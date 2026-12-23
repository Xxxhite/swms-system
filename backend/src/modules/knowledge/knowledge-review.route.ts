import { categoryInput, documentInput, decisionInput } from "./knowledge-review.validation"
import {
  listKnowledgeRequests,
  knowledgeRequestDetail,
  requestCategoryChange,
  requestDocumentChange,
  decideKnowledgeRequest,
} from "./knowledge-review.service"
import { Elysia } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { ok } from "@/utils/response"
import { knowledgeId } from "./knowledge-document.validation"

export function createKnowledgeReviewRoutes() {
  return new Elysia({ prefix: "/knowledge", tags: ["知识审批"] })
    .use(createAuthentication())
    .get("/requests", async ({ actor }) => ok(await listKnowledgeRequests(actor)), {
      auth: "active",
    })

    .get(
      "/requests/:id/details",
      async ({ actor, params: { id } }) => ok(await knowledgeRequestDetail(actor, id)),
      { auth: "active", params: knowledgeId },
    )
    .post(
      "/categories/:id/request",
      async ({ actor, params: { id }, body }) => ok(await requestCategoryChange(actor, id, body)),
      { auth: "active", params: knowledgeId, body: categoryInput },
    )
    .post(
      "/drafts/:id/request",
      async ({ actor, params: { id }, body }) => ok(await requestDocumentChange(actor, id, body)),
      { auth: "active", params: knowledgeId, body: documentInput },
    )
    .post(
      "/requests/:id/decision",
      async ({ actor, params: { id }, body }) => ok(await decideKnowledgeRequest(actor, id, body)),
      { auth: "active", params: knowledgeId, body: decisionInput },
    )
}
