import { Elysia, t } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { identityService, type IdentityService } from "@/modules/identity/identity.service"
import { ok } from "@/utils/response"
import { HeadquartersService } from "./headquarters.service"
import {
  headquartersDraft,
  headquartersDraftUpdate,
  headquartersId,
  headquartersQuery,
} from "./headquarters.validation"

export function createHeadquartersRoutes(
  service = new HeadquartersService(),
  identities: IdentityService = identityService,
) {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication(identities))
    .get("/", async ({ actor, query }) => ok(await service.list(actor, query)), {
      auth: "active",
      query: headquartersQuery,
    })
    .get(
      "/partner-options",
      async ({ actor, query }) => ok(await service.partnerOptions(actor, query)),
      {
        auth: "active",
        query: t.Object({ keyword: t.Optional(t.String({ maxLength: 150 })) }),
      },
    )
    .get("/:id", async ({ actor, params }) => ok(await service.getDraft(actor, params.id)), {
      auth: "active",
      params: headquartersId,
    })
    .post("/", async ({ actor, body }) => ok(await service.createDraft(actor, body)), {
      auth: "active",
      body: headquartersDraft,
    })
    .patch(
      "/:id",
      async ({ actor, params, body: { version, ...draft } }) =>
        ok(await service.updateDraft(actor, params.id, version, draft)),
      {
        auth: "active",
        params: headquartersId,
        body: headquartersDraftUpdate,
      },
    )
}
