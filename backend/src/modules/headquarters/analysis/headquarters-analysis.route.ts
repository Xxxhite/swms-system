import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import { createAuthentication } from "@/plugins/auth"
import { ok } from "@/utils/response"
import {
  projectDistribution,
  headquartersReportQuery,
  distributionDetails,
  distributionDetailsQuery,
} from "./headquarters-analysis.service"

import { headquartersProgress, headquartersProgressQuery } from "./headquarters-analysis-progress"

import { headquartersRisk, headquartersRiskQuery } from "./headquarters-analysis-risk"

import { exportHeadquarters } from "./headquarters-analysis-export"
const exportQuery = t.Object({
  ...distributionDetailsQuery.properties,
  ...headquartersProgressQuery.properties,
  ...headquartersRiskQuery.properties,
})
const exportsParam = t.Object({
  kind: t.Union([t.Literal("distribution"), t.Literal("outcomes"), t.Literal("risk")]),
})
export function createHeadquartersAnalysisRoutes() {
  return new Elysia({ prefix: "/analysis/headquarters", tags: ["总部管理分析"] })
    .use(createAuthentication())
    .get(
      "/distribution/details",
      async ({ actor, query }) =>
        ok(
          await db.transaction((tx) => distributionDetails(tx, actor, query), {
            isolationLevel: "repeatable read",
            accessMode: "read only",
          }),
        ),
      { auth: "active", query: distributionDetailsQuery },
    )
    .get(
      "/exports/:kind",
      async ({ actor, params, query }) =>
        new Response(
          (await exportHeadquarters(actor, params.kind, query)) as Uint8Array<ArrayBuffer>,
          {
            headers: {
              "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              "Content-Disposition": 'attachment; filename="headquarters-' + params.kind + '.xlsx"',
            },
          },
        ),
      { auth: "active", params: exportsParam, query: exportQuery },
    )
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
