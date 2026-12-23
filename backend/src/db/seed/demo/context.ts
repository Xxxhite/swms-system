import { DEMO_PASSWORD } from "./password"
import assert from "node:assert/strict"
import { app } from "@/app"
import { businessDate, nextDay } from "@/modules/service-task/service-task-calendar"
import { reconcileInstitutionAdmin } from "@/modules/identity/identity.seed.repository"
import { db } from "../../index"
import * as s from "../../schema"

type User = typeof s.users.$inferSelect
type Versioned = { id: number; version: number }
export type Row = { id: number }
type Call = <T = Versioned>(
  path: string,
  username: string,
  method?: string,
  body?: unknown,
) => Promise<T>
export type Fixture = {
  call: Call
  people: (name: string) => User
  day: (offset: number) => string
  download: (path: string, username: string) => Promise<Uint8Array>
}

export const keys = () => crypto.randomUUID()
const hq = (entries: string[]) => entries.map((entry) => "headquarters:project:" + entry)
const managerGrants = hq([
  "view",
  "draft",
  "amount",
  "submit",
  "members",
  "dimensions",
  "plan",
  "outcome",
  "outcome-review",
  "change",
  "material-manage",
  "assessment",
  "closure",
  "terminate",
  "receivable-view",
  "installment",
  "receipt",
  "followup-view",
  "followup-create",
  "followup-complete",
])
const reviewerGrants = hq([
  "view",
  "approve",
  "amount",
  "receivable-view",
  "outcome-review",
  "change-review",
  "material-check",
  "closure-review",
  "terminate-review",
  "receipt-review",
])
const knowledgeMaintainer = ["knowledge:category:maintain", "knowledge:document:maintain"]

export async function configureDefenseFixtures(): Promise<Fixture> {
  const users = await db.select().from(s.users)
  const people = (name: string) => {
    const user = users.find((u) => u.username === name)
    assert.ok(user && user.status === "ACTIVE", "缺少有效虚构责任人：" + name)
    return user
  }
  // Narrow, explicit per-person duties: no global changes to ordinary roles.
  const grants = {
    project_manager: [...managerGrants, "knowledge:view", "knowledge:change:approve"],
    manager_b: [...managerGrants, "knowledge:view", "knowledge:change:approve"],
    department: reviewerGrants,
    department_b: reviewerGrants,
    supervisor: [...hq(["view", "outcome"]), ...knowledgeMaintainer],
    senior_director: [
      ...hq(["view", "outcome"]),
      "knowledge:view",
      "knowledge:document:download",
      ...knowledgeMaintainer,
    ],
    social: ["knowledge:category:maintain"],
  }
  const catalog = new Set((await db.select().from(s.permissions)).map((p) => p.code))
  await db.transaction(async (tx) => {
    for (const [username, permissionCodes] of Object.entries(grants)) {
      for (const permissionCode of permissionCodes) {
        assert.ok(catalog.has(permissionCode), "缺少权限目录：" + permissionCode)
        await tx
          .insert(s.userExtraPermissions)
          .values({ userId: people(username).id, permissionCode })
          .onDuplicateKeyUpdate({ set: { permissionCode } })
      }
    }
  })
  await reconcileInstitutionAdmin(db, true)
  const tokens = new Map<string, string>()
  const raw = async <T>(
    path: string,
    token: string | undefined,
    method: string,
    body?: unknown,
  ) => {
    const headers: Record<string, string> = token ? { authorization: "Bearer " + token } : {}
    if (body !== undefined && !(body instanceof FormData))
      headers["content-type"] = "application/json"
    const response = await app.handle(
      new Request("http://localhost/api" + path, {
        method,
        headers,
        body:
          body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      }),
    )
    const result = (await response.json()) as { code: number; message: string; data: T }
    // Avoid logging request bodies, token, or passwords; only safe route, status and message.
    assert.ok(
      response.status === 200 && result.code === 0,
      method + " " + path + " " + response.status + " " + result.code + " " + result.message,
    )
    return result.data
  }
  const call: Call = async <T = Versioned>(
    path: string,
    username: string,
    method = "GET",
    body?: unknown,
  ) => {
    let token = tokens.get(username)
    if (!token) {
      people(username)
      token = (
        await raw<{ token: string }>("/auth/login", undefined, "POST", {
          username,
          password: DEMO_PASSWORD,
        })
      ).token
      tokens.set(username, token)
    }
    return raw<T>(path, token, method, body)
  }
  const download = async (path: string, username: string) => {
    await call("/auth/profile", username)
    const token = tokens.get(username)
    assert.ok(token)
    const response = await app.handle(
      new Request("http://localhost/api" + path, { headers: { Authorization: "Bearer " + token } }),
    )
    assert.equal(response.status, 200, path + " 文件下载失败")
    return new Uint8Array(await response.arrayBuffer())
  }
  const today = businessDate()
  return { call, people, download, day: (offset) => nextDay(today, offset) }
}
