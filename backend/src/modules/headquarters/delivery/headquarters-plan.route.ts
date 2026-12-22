import { Elysia } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { identityService, type IdentityService } from "@/modules/identity/identity.service"
import { ok } from "@/utils/response"
import { HeadquartersPlanService } from "./headquarters-plan.service"
import { headquartersPlanDraft, headquartersPlanVersion } from "./headquarters-plan.validation"
import { headquartersId } from "../project/headquarters.validation"

export function createHeadquartersPlanRoutes(
  service = new HeadquartersPlanService(),
  identities: IdentityService = identityService,
) {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication(identities))
    .get("/:id/plan", async ({ actor, params }) => ok(await service.get(actor, params.id)), {
      auth: "active",
      params: headquartersId,
    })
    .put(
      "/:id/plan",
      async ({ actor, params, body }) => ok(await service.save(actor, params.id, body)),
      {
        auth: "active",
        params: headquartersId,
        body: headquartersPlanDraft,
      },
    )
    .post(
      "/:id/plan/confirm",
      async ({ actor, params, body }) => ok(await service.confirm(actor, params.id, body.version)),
      {
        auth: "active",
        params: headquartersId,
        body: headquartersPlanVersion,
      },
    )
}
