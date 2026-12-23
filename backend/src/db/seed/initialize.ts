import { DEMO_PASSWORD } from "./demo/password"
import { db, pool } from "../index"
import { seedIdentity } from "@/modules/identity/identity.seed.repository"

// 统一初始化身份目录、所有默认角色权限及管理员。
try {
  await seedIdentity(db, { adminUsername: "admin", adminPassword: DEMO_PASSWORD })
  console.log("身份与权限初始化完成；已有账号和密码保持原样")
} finally {
  await pool.end()
}
