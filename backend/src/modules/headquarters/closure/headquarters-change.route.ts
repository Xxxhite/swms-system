import { submit, decide } from "./headquarters-change.validation"
import {
  listProjectChanges,
  submitProjectChange,
  listChangeReviews,
  decideProjectChange,
} from "./headquarters-change.service"
import { Elysia } from "elysia"
import { createAuthentication } from "@/plugins/auth"
import { ok } from "@/utils/response"
import { headquartersId } from "../project/headquarters.validation"

export function createHeadquartersChangeRoutes() {
  return new Elysia({ prefix: "/headquarters", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/projects/:id/changes",
      async ({ actor, params: { id } }) => ok(await listProjectChanges(actor, id)),
      { auth: "active", params: headquartersId },
    )
    .post(
      "/projects/:id/changes",
      async ({ actor, params: { id }, body }) => ok(await submitProjectChange(actor, id, body)),
      { auth: "active", params: headquartersId, body: submit },
    )
    .get("/change-reviews", async ({ actor }) => ok(await listChangeReviews(actor)), {
      auth: "active",
    })
    .post(
      "/change-reviews/:id/decision",
      async ({ actor, params: { id }, body }) => ok(await decideProjectChange(actor, id, body)),
      { auth: "active", params: headquartersId, body: decide },
    )
}
