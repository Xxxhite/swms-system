import { knowledgePermissions } from "@/modules/knowledge/knowledge-permissions"
import { headquartersPermissionEntries } from "@/modules/headquarters/shared/headquarters-permissions"
import { permissions } from "./schema"
import { grantFeedbackPermissions } from "@/modules/feedback/feedback.seed"
import { grantManagementPermissions } from "@/modules/management/management.seed"
import { grantExecutionPermissions } from "@/modules/execution/execution.seed"
import { grantTaskPermissions } from "@/modules/task/task.seed"
import { grantResourcePermissions } from "@/modules/resource/resource.seed"
import { seedProjects, grantBusinessPermissions } from "@/modules/project/project.seed.repository"
import { db, pool } from "./index"
import { seedIdentity } from "@/modules/identity/identity.seed.repository"

// 显式初始化入口：从本地环境取密码，完成或失败后均关闭数据库连接池。
try {
  if (process.argv.includes("--knowledge-permissions")) {
    for (const entry of knowledgePermissions)
      await db
        .insert(permissions)
        .values(entry)
        .onDuplicateKeyUpdate({ set: { name: entry.name } })
    console.log("知识管理权限目录已登记，未向任何角色或账号授权")
  } else if (process.argv.includes("--headquarters-permissions")) {
    // Only register permissions. Grants are explicit through role or user administration.
    for (const entry of headquartersPermissionEntries)
      await db
        .insert(permissions)
        .values(entry)
        .onDuplicateKeyUpdate({ set: { name: entry.name } })
    console.log("总部项目权限目录已登记，未向任何角色或账号授权")
  } else if (process.argv.includes("--feedback-permissions")) {
    console.log(
      JSON.stringify(await grantFeedbackPermissions(db, process.argv.includes("--apply")), null, 2),
    )
  } else if (process.argv.includes("--management-permissions")) {
    console.log(
      JSON.stringify(
        await grantManagementPermissions(db, process.argv.includes("--apply")),
        null,
        2,
      ),
    )
  } else if (process.argv.includes("--execution-permissions")) {
    console.log(
      JSON.stringify(
        await grantExecutionPermissions(db, process.argv.includes("--apply")),
        null,
        2,
      ),
    )
  } else if (process.argv.includes("--task-permissions")) {
    console.log(
      JSON.stringify(await grantTaskPermissions(db, process.argv.includes("--apply")), null, 2),
    )
  } else if (process.argv.includes("--resource-permissions")) {
    console.log(
      JSON.stringify(await grantResourcePermissions(db, process.argv.includes("--apply")), null, 2),
    )
  } else {
    await seedIdentity(db, {
      adminUsername: process.env.SEED_ADMIN_USERNAME ?? "admin",
      adminPassword: process.env.SEED_ADMIN_PASSWORD ?? "",
      ...(process.argv.includes("--demo")
        ? { demoPassword: process.env.SEED_DEMO_PASSWORD ?? "" }
        : {}),
    })
    if (process.argv.includes("--business-permissions")) await grantBusinessPermissions(db)
    if (process.argv.includes("--projects"))
      await seedProjects(db, process.env.SEED_ADMIN_USERNAME ?? "admin")
    console.log(
      process.argv.includes("--projects")
        ? "身份与虚构项目初始化完成；已有账号和密码保持原样"
        : process.argv.includes("--business-permissions")
          ? "业务权限补充完成；已有授权保持原样"
          : "身份初始化完成；已有账号和密码保持原样",
    )
  }
} finally {
  await pool.end()
}
