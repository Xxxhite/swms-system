import { Elysia } from "elysia"
import { db } from "@/db"
import { createAuthentication } from "@/plugins/auth"
import { ok } from "@/utils/response"
import { projectDistribution, headquartersReportQuery } from "./headquarters-analysis.service"

import { headquartersProgress, headquartersProgressQuery } from "./headquarters-analysis-progress"

import { headquartersRisk, headquartersRiskQuery } from "./headquarters-analysis-risk"

export function createHeadquartersAnalysisRoutes() {
  return new Elysia({ prefix: "/analysis/headquarters", tags: ["总部管理分析"] })
    .use(createAuthentication())
    .get(
      "/receivable-risk",
      async ({ actor, query }) =>
        ok(
          await db.transaction((tx) => headquartersRisk(tx, actor, query), {
            isolationLevel: "repeatable read",
            accessMode: "read only",
          }),
        ),
      { auth: "active", query: headquartersRiskQuery },
    )
    .get(
      "/outcome-deviation",
      async ({ actor, query }) =>
        ok(
          await db.transaction((tx) => headquartersProgress(tx, actor, query), {
            isolationLevel: "repeatable read",
            accessMode: "read only",
          }),
        ),
      { auth: "active", query: headquartersProgressQuery },
    )
    .get(
      "/distribution",
      async ({ actor, query }) =>
        ok(
          await db.transaction((tx) => projectDistribution(tx, actor, query), {
            isolationLevel: "repeatable read",
            accessMode: "read only",
          }),
        ),
      { auth: "active", query: headquartersReportQuery },
    )
}
