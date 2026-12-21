import { Elysia, t } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { identityService, type IdentityService } from "@/modules/identity/identity.service"
import { ok } from "@/utils/response"
import { HeadquartersDimensionsService } from "./headquarters-dimensions.service"
import { headquartersId } from "./headquarters.validation"

const code = t.String({ minLength: 1, maxLength: 100 })
const body = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    districtCode: t.Union([t.String({ minLength: 1, maxLength: 24 }), t.Null()]),
    serviceFieldCode: t.Union([code, t.Null()]),
    objectCodes: t.Array(code, { maxItems: 20 }),
    brandCodes: t.Array(code, { maxItems: 20 }),
  },
  { additionalProperties: false },
)

export function createHeadquartersDimensionRoutes(
  service = new HeadquartersDimensionsService(),
  identities: IdentityService = identityService,
) {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication(identities))
    .get("/dimension-options", ({ actor }) => ok(service.options(actor)), { auth: "active" })
    .get("/:id/dimensions", async ({ actor, params }) => ok(await service.get(actor, params.id)), {
      auth: "active",
      params: headquartersId,
    })
    .put(
      "/:id/dimensions",
      async ({ actor, params, body }) => ok(await service.update(actor, params.id, body)),
      {
        auth: "active",
        params: headquartersId,
        body,
      },
    )
}
