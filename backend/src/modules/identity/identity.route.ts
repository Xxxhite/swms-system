import { Elysia, t } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { ok } from "@/utils/response"
import { AppError } from "@/utils/errors"
import { dictionaries } from "./identity.constants"
import { identityService, type IdentityService } from "./identity.service"
import {
  authorizationFields,
  idParams,
  listQuery,
  orgFields,
  placementFields,
  roleFields,
  text,
  nullableText,
  version,
} from "./identity.validation"

/** 创建组织、人员、注册审核和角色路由；本层声明参数规则，业务校验交给服务层。 */
export function createIdentityRoutes(service: IdentityService = identityService) {
  return new Elysia({ tags: ["系统管理"] })
    .use(createAuthentication(service))
    .guard({ auth: "active" }, (app) =>
      app
        .get("/orgs/tree", async ({ actor }) => ok(await service.orgs(actor)))
        .post("/orgs", async ({ actor, body }) => ok(await service.saveOrg(actor, null, body)), {
          body: t.Object(orgFields),
        })
        .put(
          "/orgs/:id",
          async ({ actor, body, params }) => ok(await service.saveOrg(actor, params.id, body)),
          { params: idParams, body: t.Object({ ...orgFields, ...version }) },
        )
        .delete(
          "/orgs/:id",
          async ({ actor, params, query }) =>
            ok(await service.deleteOrg(actor, params.id, query.version)),
          {
            params: idParams,
            query: t.Object({ version: t.Numeric({ minimum: 1, multipleOf: 1 }) }),
          },
        )
        .get("/dictionaries/:type", ({ params }) => {
          if (!Object.hasOwn(dictionaries, params.type)) throw AppError.notFound()
          return ok(dictionaries[params.type as keyof typeof dictionaries])
        })
        .get(
          "/users",
          async ({ actor, query }) =>
            ok(
              await service.listUsers(actor, {
                ...query,
                page: query.page ?? 1,
                pageSize: query.pageSize ?? 20,
              }),
            ),
          { query: listQuery },
        )
        .get("/users/:id", async ({ actor, params }) => ok(await service.user(actor, params.id)), {
          params: idParams,
        })
        .put(
          "/users/:id",
          async ({ actor, params, body }) => ok(await service.updateUser(actor, params.id, body)),
          {
            params: idParams,
            body: t.Object({
              ...version,
              ...placementFields,
              name: text(50),
              phone: text(32),
              socialWorkerNo: nullableText(),
              serviceFieldCode: nullableText(),
              serviceFieldCodes: t.Optional(
                t.Array(text(), {
                  minItems: 1,
                  maxItems: 23,
                  error: "请至少选择一个服务领域，且不超过23个",
                }),
              ),
            }),
          },
        )
        .put(
          "/users/:id/status",
          async ({ actor, params, body }) => ok(await service.status(actor, params.id, body)),
          {
            params: idParams,
            body: t.Object({
              ...version,
              status: t.Union([t.Literal("ACTIVE"), t.Literal("DISABLED"), t.Literal("LEFT")]),
            }),
          },
        )
        .put(
          "/users/:id/authorization",
          async ({ actor, params, body }) => ok(await service.authorize(actor, params.id, body)),
          { params: idParams, body: t.Object({ ...version, ...authorizationFields }) },
        )
        .get(
          "/registrations",
          async ({ actor, query }) =>
            ok(
              await service.listUsers(
                actor,
                { ...query, page: query.page ?? 1, pageSize: query.pageSize ?? 20 },
                true,
              ),
            ),
          { query: listQuery },
        )
        .get(
          "/registrations/:id",
          async ({ actor, params }) => ok(await service.user(actor, params.id, true)),
          { params: idParams },
        )
        .post(
          "/registrations/:id/approve",
          async ({ actor, params, body }) => ok(await service.approve(actor, params.id, body)),
          {
            params: idParams,
            body: t.Object({ ...version, ...placementFields, ...authorizationFields }),
          },
        )
        .post(
          "/registrations/:id/reject",
          async ({ actor, params, body }) => ok(await service.reject(actor, params.id, body)),
          { params: idParams, body: t.Object({ ...version, comment: text(1000) }) },
        )
        .get("/roles", async ({ actor }) => ok(await service.roleList(actor)))
        .post("/roles", async ({ actor, body }) => ok(await service.saveRole(actor, null, body)), {
          body: t.Object(roleFields),
        })
        .put(
          "/roles/:id",
          async ({ actor, params, body }) => ok(await service.saveRole(actor, params.id, body)),
          { params: idParams, body: t.Object({ ...version, ...roleFields }) },
        )
        .delete(
          "/roles/:id",
          async ({ actor, params, query }) =>
            ok(await service.deleteRole(actor, params.id, query.version)),
          {
            params: idParams,
            query: t.Object({ version: t.Numeric({ minimum: 1, multipleOf: 1 }) }),
          },
        )
        .get(
          "/roles/:id/permissions",
          async ({ actor, params }) => {
            const role = (await service.roleList(actor)).find((item) => item.id === params.id)
            if (!role) throw AppError.notFound()
            return ok({ permissionCodes: role.permissionCodes, version: role.version })
          },
          { params: idParams },
        )
        .put(
          "/roles/:id/permissions",
          async ({ actor, params, body }) =>
            ok(await service.rolePermissions(actor, params.id, body.permissionCodes, body.version)),
          {
            params: idParams,
            body: t.Object({ ...version, permissionCodes: t.Array(text(), { maxItems: 100 }) }),
          },
        )
        .get("/permissions", async ({ actor }) => ok(await service.permissionList(actor))),
    )
}
