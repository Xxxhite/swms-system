export {}

const { DB_HOST, DB_NAME, DB_PORT, NODE_ENV } = process.env
if (
  DB_NAME !== "swms" ||
  Number(DB_PORT) !== 3306 ||
  !["127.0.0.1", "localhost", "::1"].includes(DB_HOST ?? "") ||
  !["development", "test"].includes(NODE_ENV ?? "development")
) {
  throw new Error("数据库测试仅使用本机 3306 的 swms，请先停止本地服务")
}

const env = {
  ...process.env,
  NODE_ENV: "test",
  DEMO_DELEGATION_ENABLED: "0",
  DEV_SUPERADMIN_USERNAME: "",
  TEST_SUPERADMIN_USERNAME: "",
  SWMS_DB_TEST: "1",
}
async function run(args: string[], variables: NodeJS.ProcessEnv) {
  return Bun.spawn([process.execPath, ...args], {
    env: variables,
    stdout: "inherit",
    stderr: "inherit",
  }).exited
}

let code = 0
try {
  if (!process.argv.includes("--demo-only")) {
    code = await run(
      ["test", "src/modules/identity/identity.integration.test.ts", "--timeout=20000"],
      env,
    )
  }
  if (code === 0)
    code = await run(["test", "src/db/demo-data.integration.test.ts", "--timeout=120000"], env)
} finally {
  const reset = await run(["run", "db:reset:defense"], process.env)
  if (reset !== 0) code = reset
}
process.exit(code)
