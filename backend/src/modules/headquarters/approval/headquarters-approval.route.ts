import { Elysia } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { identityService, type IdentityService } from "@/modules/identity/identity.service"
import { ok } from "@/utils/response"
import { HeadquartersApprovalService } from "./headquarters-approval.service"
import {
  initiationDecision,
  initiationInbox,
  initiationSubmission,
} from "./headquarters-approval.validation"
import { headquartersId } from "../project/headquarters.validation"

export function createHeadquartersApprovalRoutes(
  service = new HeadquartersApprovalService(),
  identities: IdentityService = identityService,
) {
  return new Elysia({ prefix: "/headquarters", tags: ["总部项目"] })
    .use(createAuthentication(identities))
    .get(
      "/projects/:id/approvers",
      async ({ actor, params }) => ok(await service.candidates(actor, params.id)),
      {
        auth: "active",
        params: headquartersId,
      },
    )
    .get(
      "/projects/:id/initiation-history",
      async ({ actor, params }) => ok(await service.history(actor, params.id)),
      {
        auth: "active",
        params: headquartersId,
      },
    )
    .post(
      "/projects/:id/submit",
      async ({ actor, params, body }) =>
        ok(await service.submit(actor, params.id, body.version, body.approverId)),
      {
        auth: "active",
        params: headquartersId,
        body: initiationSubmission,
      },
    )
    .get(
      "/approvals",
      async ({ actor, query }) => ok(await service.inbox(actor, query.page, query.status)),
      {
        auth: "active",
        query: initiationInbox,
      },
    )
    .post(
      "/approvals/:id/approve",
      async ({ actor, params, body }) =>
        ok(await service.decide(actor, params.id, body.version, true, body.comment)),
      {
        auth: "active",
        params: headquartersId,
        body: initiationDecision,
      },
    )
    .post(
      "/approvals/:id/reject",
      async ({ actor, params, body }) =>
        ok(await service.decide(actor, params.id, body.version, false, body.comment)),
      {
        auth: "active",
        params: headquartersId,
        body: initiationDecision,
      },
    )
}
