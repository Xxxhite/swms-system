import { Elysia, t } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { identityService, type IdentityService } from "@/modules/identity/identity.service"
import { ok } from "@/utils/response"
import { HeadquartersMembersService } from "./headquarters-members.service"
import { headquartersId } from "./headquarters.validation"

const uid = t.Integer({ minimum: 1, maximum: 4294967295 })
const membership = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    managerId: t.Union([uid, t.Null()]),
    signerId: t.Union([uid, t.Null()]),
    members: t.Array(
      t.Object({ userId: uid, role: t.Union([t.Literal("MEMBER"), t.Literal("SUPERVISOR")]) }),
      { maxItems: 100 },
    ),
  },
  { additionalProperties: false },
)

export function createHeadquartersMemberRoutes(
  service = new HeadquartersMembersService(),
  identities: IdentityService = identityService,
) {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication(identities))
    .get("/:id/members", async ({ actor, params }) => ok(await service.get(actor, params.id)), {
      auth: "active",
      params: headquartersId,
    })
    .put(
      "/:id/members",
      async ({ actor, params, body }) => ok(await service.update(actor, params.id, body)),
      {
        auth: "active",
        params: headquartersId,
        body: membership,
      },
    )
}
