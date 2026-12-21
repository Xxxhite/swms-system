import { Elysia } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { identityService, type IdentityService } from "@/modules/identity/identity.service"
import { ok } from "@/utils/response"
import { HeadquartersService } from "./headquarters.service"
import { headquartersQuery } from "./headquarters.validation"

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
}
