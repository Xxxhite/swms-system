/**
 * 环境变量读取与默认值。
 * 约定：新增环境变量时同步更新 backend/.env.example（仓库约定，见 AGENTS 约定文档）。
 */

/** 读取正整数配置；空值、非整数或非法值使用指定默认值。 */
function toPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback
}

export const env = {
  knowledgeUploadDir: process.env.KNOWLEDGE_UPLOAD_DIR?.trim() || "./storage/knowledge",
  executionUploadDir: process.env.EXECUTION_UPLOAD_DIR?.trim() || "./storage/execution",
  executionUploadMaxBytes: toPositiveInt(process.env.EXECUTION_UPLOAD_MAX_BYTES, 10 * 1024 * 1024),
  headquartersUploadDir: process.env.HEADQUARTERS_UPLOAD_DIR?.trim() || "./storage/headquarters",
  uploadDir: process.env.UPLOAD_DIR?.trim() || "./storage/contracts",
  uploadMaxBytes: toPositiveInt(process.env.UPLOAD_MAX_BYTES, 20 * 1024 * 1024),
  nodeEnv: process.env.NODE_ENV ?? "development",
  // 仅开发环境中显式指定的启用账号可全局查看、维护项目和填写服务档案。
  devSuperadminUsername: process.env.DEV_SUPERADMIN_USERNAME?.trim() ?? "",
  // 显式测试授权仅作用于拥有启用管理员角色的指定账号，可用于生产部署的测试。
  testSuperadminUsername: process.env.TEST_SUPERADMIN_USERNAME?.trim() ?? "",
  // 单会话代办仅允许显式指定的本机虚构开发/测试库；生产部署无条件关闭。
  demoDelegationEnabled:
    process.env.DEMO_DELEGATION_ENABLED === "1" &&
    ["development", "test"].includes(process.env.NODE_ENV ?? "development") &&
    ["localhost", "127.0.0.1", "::1"].includes(process.env.DB_HOST?.trim() ?? "") &&
    process.env.DB_NAME === "swms" &&
    Number(process.env.DB_PORT) === 3306 &&
    process.env.DEMO_DELEGATION_DATABASE === process.env.DB_NAME,
  // 线上由本机 Nginx 转发；显式指定 HOST 可调整监听地址。
  host: process.env.HOST?.trim() || "127.0.0.1",
  port: toPositiveInt(process.env.PORT, 6174),
  jwtSecret: process.env.JWT_SECRET?.trim() ?? "",
  jwtExpiresSeconds: toPositiveInt(process.env.JWT_EXPIRES_SECONDS, 28800),
  /**
   * 允许跨域的前端地址，多个用英文逗号分隔。
   * 默认放本机 Vite 的 localhost 与 127.0.0.1 两种访问地址；
   * 凭证走请求头，CORS credentials 显式关闭。
   */
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:6173,http://127.0.0.1:6173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
} as const

export const isDev = env.nodeEnv !== "production"
