import { afterAll, describe, expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { db, pool } from "../../index"
import * as s from "../../schema"
import { verifyPassword } from "@/utils/password"
import { DEMO_PASSWORD } from "./password"
import { verifyAttachments } from "./verify"

const enabled = process.env.SWMS_DB_TEST === "1" && process.env.DB_NAME === "swms"
describe.skipIf(!enabled)("答辩初始数据", () => {
  afterAll(async () => pool.end())
  test("实际账号、合同归属、业务状态和完整附件", async () => {
    const users = await db.select().from(s.users)
    expect(users).toHaveLength(24)
    expect(new Set(users.map((u) => u.phone)).size).toBe(24)
    expect(new Set(users.map((u) => u.positionCode).filter(Boolean)).size).toBe(11)
    expect(new Set(users.map((u) => u.status)).size).toBe(5)
    expect(new Set(users.map((u) => u.dataScope)).size).toBe(4)
    for (const user of users) {
      expect(await verifyPassword(DEMO_PASSWORD, user.passwordHash)).toBe(true)
      if (user.supervisorId !== null)
        expect(users.find((u) => u.id === user.supervisorId)?.status).toBe("ACTIVE")
    }
    expect(await db.select().from(s.projects)).toHaveLength(4)
    expect(await db.select().from(s.headquartersProjects)).toHaveLength(9)
    expect(await db.select().from(s.monthlyReports)).toHaveLength(66)
    expect(await db.select().from(s.knowledgeDocuments)).toHaveLength(5)
    expect(await db.select().from(s.projectMemberships)).toHaveLength(10)
    expect(await db.select().from(s.projects).where(eq(s.projects.code, "DEMO3-1"))).toHaveLength(1)
    expect((await verifyAttachments()).files).toBe(26)
  }, 30000)
})
