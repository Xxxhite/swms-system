import { createKnowledgeReadRoutes } from "./knowledge/knowledge-read.route"
import { createKnowledgeReviewRoutes } from "./knowledge/knowledge-review.route"
import { createKnowledgeDocumentRoutes } from "./knowledge/knowledge-document.route"
import { createKnowledgeCatalogRoutes } from "./knowledge/knowledge-catalog.route"
import { createHeadquartersFollowupRoutes } from "./headquarters/analysis/headquarters-followup.route"
import { createHeadquartersAnalysisRoutes } from "./headquarters/analysis/headquarters-analysis.route"
import { createHeadquartersApprovalRoutes } from "./headquarters/approval/headquarters-approval.route"
import { createHeadquartersMemberRoutes } from "./headquarters/project/headquarters-members.route"
import { createHeadquartersDimensionRoutes } from "./headquarters/project/headquarters-dimensions.route"
import { createHeadquartersMetricRoutes } from "./headquarters/delivery/headquarters-metric.route"
import { createHeadquartersReceivableRoutes } from "./headquarters/finance/headquarters-receivable.route"
import { createHeadquartersDispositionRoutes } from "./headquarters/closure/headquarters-disposition.route"
import { createHeadquartersClosureRoutes } from "./headquarters/closure/headquarters-closure.route"
import { createHeadquartersAssessmentRoutes } from "./headquarters/closure/headquarters-assessment.route"
import { createHeadquartersMaterialRoutes } from "./headquarters/closure/headquarters-material.route"
import { createHeadquartersChangeRoutes } from "./headquarters/closure/headquarters-change.route"
import { createHeadquartersOutcomeReviewRoutes } from "./headquarters/delivery/headquarters-outcome-review.route"
import { createHeadquartersOutcomeRoutes } from "./headquarters/delivery/headquarters-outcome.route"
import { createHeadquartersPlanRoutes } from "./headquarters/delivery/headquarters-plan.route"
import { createHeadquartersRoutes } from "./headquarters/project/headquarters.route"
import { createFeedbackRoutes } from "./feedback/feedback.route"
import { createManagementFollowupRoutes } from "./management-followup/management-followup.route"
import { createDashboardRoutes } from "./dashboard/dashboard.route"
import { createRegistrationRoutes } from "./execution/registration/registration.route"
import { createRegionRoutes } from "./region/region.route"
import { createOutcomeRoutes } from "./outcome/outcome.route"
import { createExecutionRoutes } from "./execution/execution.route"
import { createParticipationRoutes } from "./execution/registration/participation.route"
import { createServiceTaskRoutes } from "./service-task/service-task.route"
import { createPlanRoutes } from "./service-task/plan.route"
import { createResourceRoutes } from "./resource/resource.route"
import { createFileRoutes } from "./file/file.route"
import { createContractPackageRoutes } from "./contract-package/contract-package.route"
import { createServiceRecordRoutes } from "./service-record/service-record.route"
import { createApprovalRoutes } from "./approval/approval.route"
import { createAnalysisRoutes } from "./analysis/analysis.route"
import type { AnyElysia } from "elysia"
import { createAuthRoutes } from "./auth/auth.route"
import { createIdentityRoutes } from "./identity/identity.route"
import { createAuditLogRoutes } from "./audit-log/audit-log.route"

/**
 * 业务模块注册入口，由 app.ts 统一挂载。
 *
 * 模块按业务组织，按实际职责拆分文件：
 * - xxx.route.ts        Elysia 实例，只做路由声明和参数校验，prefix 由模块自带
 * - xxx.service.ts      业务编排，写业务规则、状态流转、审批链路
 * - xxx.repository.ts   数据库读写，只有这里可以直接用 @/db 的 db 实例
 *
 * 多个模块需要同一事务快照时直接复用已有仓储，不另建纯别名文件。
 *
 * 所有模块统一挂在 /api 下，例如 service 模块声明 prefix "/service"，
 * 最终路径就是 /api/service/...。
 *
 * 仅注册已实现的模块；待业务需求与表结构确认后再接入模块骨架。
 */
export const modules: AnyElysia[] = [
  createFeedbackRoutes(),
  createManagementFollowupRoutes(),
  createDashboardRoutes(),
  createHeadquartersRoutes(),
  createKnowledgeCatalogRoutes(),
  createKnowledgeDocumentRoutes(),
  createKnowledgeReviewRoutes(),
  createKnowledgeReadRoutes(),
  createHeadquartersAnalysisRoutes(),
  createHeadquartersFollowupRoutes(),
  createHeadquartersPlanRoutes(),
  createHeadquartersOutcomeRoutes(),
  createHeadquartersOutcomeReviewRoutes(),
  createHeadquartersChangeRoutes(),
  createHeadquartersMaterialRoutes(),
  createHeadquartersAssessmentRoutes(),
  createHeadquartersClosureRoutes(),
  createHeadquartersDispositionRoutes(),
  createHeadquartersReceivableRoutes(),
  createHeadquartersMetricRoutes(),
  createHeadquartersDimensionRoutes(),
  createHeadquartersMemberRoutes(),
  createHeadquartersApprovalRoutes(),
  createRegistrationRoutes(),
  createRegionRoutes(),
  createAuthRoutes(),
  createServiceTaskRoutes(),
  createOutcomeRoutes(),
  createExecutionRoutes(),
  createParticipationRoutes(),
  createPlanRoutes(),
  createIdentityRoutes(),
  createAuditLogRoutes(),
  createResourceRoutes(),
  createContractPackageRoutes(),
  createContractPackageRoutes(undefined, undefined, "/service/contract-package-projects"),
  createServiceRecordRoutes(),
  createServiceRecordRoutes(undefined, undefined, "records"),
  createApprovalRoutes(),
  createAnalysisRoutes(),
  createFileRoutes(),
]
