export const headquartersViewPermission = "headquarters:project:view"
export const headquartersScopePermission = "headquarters:project:scope"

export const headquartersDraftPermission = "headquarters:project:draft"
export const headquartersAmountPermission = "headquarters:project:amount"

export const headquartersSubmitPermission = "headquarters:project:submit"
export const headquartersApprovePermission = "headquarters:project:approve"

export const headquartersMembersPermission = "headquarters:project:members"

export const headquartersDimensionsPermission = "headquarters:project:dimensions"

export const headquartersPlanPermission = "headquarters:project:plan"

export const headquartersOutcomePermission = "headquarters:project:outcome"

export const headquartersOutcomeReviewPermission = "headquarters:project:outcome-review"

export const headquartersChangePermission = "headquarters:project:change"
export const headquartersChangeReviewPermission = "headquarters:project:change-review"

export const headquartersMaterialManagePermission = "headquarters:project:material-manage"
export const headquartersMaterialCheckPermission = "headquarters:project:material-check"

export const headquartersAssessmentPermission = "headquarters:project:assessment"

export const headquartersClosurePermission = "headquarters:project:closure"
export const headquartersClosureReviewPermission = "headquarters:project:closure-review"

export const headquartersTerminationPermission = "headquarters:project:terminate"
export const headquartersTerminationReviewPermission = "headquarters:project:terminate-review"

export const headquartersReceivableViewPermission = "headquarters:project:receivable-view"
export const headquartersInstallmentPermission = "headquarters:project:installment"

export const headquartersReceiptPermission = "headquarters:project:receipt"
export const headquartersReceiptReviewPermission = "headquarters:project:receipt-review"

export const headquartersFollowupView = "headquarters:project:followup-view"
export const headquartersFollowupCreate = "headquarters:project:followup-create"
export const headquartersFollowupComplete = "headquarters:project:followup-complete"

export const headquartersPermissionEntries = [
  {
    code: headquartersFollowupView,
    name: "查看授权总部风险跟进",
    module: "headquarters",
    resource: "project",
    action: "followup-view",
  },
  {
    code: headquartersFollowupCreate,
    name: "创建授权总部风险跟进",
    module: "headquarters",
    resource: "project",
    action: "followup-create",
  },
  {
    code: headquartersFollowupComplete,
    name: "办结本人总部风险跟进",
    module: "headquarters",
    resource: "project",
    action: "followup-complete",
  },
  {
    code: headquartersReceiptPermission,
    name: "登记总部项目到账及申请更正",
    module: "headquarters",
    resource: "project",
    action: "receipt",
  },
  {
    code: headquartersReceiptReviewPermission,
    name: "处理已分派总部到账更正",
    module: "headquarters",
    resource: "project",
    action: "receipt-review",
  },
  {
    code: headquartersReceivableViewPermission,
    name: "查看授权总部项目应收分期",
    module: "headquarters",
    resource: "project",
    action: "receivable-view",
  },
  {
    code: headquartersInstallmentPermission,
    name: "维护授权总部项目分期",
    module: "headquarters",
    resource: "project",
    action: "installment",
  },
  {
    code: headquartersTerminationPermission,
    name: "申请负责的总部项目终止",
    module: "headquarters",
    resource: "project",
    action: "terminate",
  },
  {
    code: headquartersTerminationReviewPermission,
    name: "审批明确指派的总部项目终止",
    module: "headquarters",
    resource: "project",
    action: "terminate-review",
  },
  {
    code: headquartersClosurePermission,
    name: "提交本人总部项目结项",
    module: "headquarters",
    resource: "project",
    action: "closure",
  },
  {
    code: headquartersClosureReviewPermission,
    name: "验收明确指派的总部结项",
    module: "headquarters",
    resource: "project",
    action: "closure-review",
  },
  {
    code: headquartersAssessmentPermission,
    name: "登记总部项目可选阶段评估",
    module: "headquarters",
    resource: "project",
    action: "assessment",
  },
  {
    code: headquartersMaterialManagePermission,
    name: "配置总部项目材料清单",
    module: "headquarters",
    resource: "project",
    action: "material-manage",
  },
  {
    code: headquartersMaterialCheckPermission,
    name: "内部核对总部项目材料",
    module: "headquarters",
    resource: "project",
    action: "material-check",
  },
  {
    code: headquartersChangePermission,
    name: "申请负责的总部项目执行变更",
    module: "headquarters",
    resource: "project",
    action: "change",
  },
  {
    code: headquartersChangeReviewPermission,
    name: "审批明确指派的总部项目变更",
    module: "headquarters",
    resource: "project",
    action: "change-review",
  },
  {
    code: headquartersOutcomeReviewPermission,
    name: "确认经授权指派的总部项目成果",
    module: "headquarters",
    resource: "project",
    action: "outcome-review",
  },
  {
    code: headquartersOutcomePermission,
    name: "登记本人参与的总部项目成果",
    module: "headquarters",
    resource: "project",
    action: "outcome",
  },
  {
    code: headquartersPlanPermission,
    name: "管理本人负责的总部项目实施计划",
    module: "headquarters",
    resource: "project",
    action: "plan",
  },
  {
    code: headquartersDimensionsPermission,
    name: "维护本人总部项目地区与分类维度",
    module: "headquarters",
    resource: "project",
    action: "dimensions",
  },
  {
    code: headquartersMembersPermission,
    name: "维护本人总部项目成员与岗位",
    module: "headquarters",
    resource: "project",
    action: "members",
  },
  {
    code: headquartersSubmitPermission,
    name: "提交本人总部项目立项",
    module: "headquarters",
    resource: "project",
    action: "submit",
  },
  {
    code: headquartersApprovePermission,
    name: "处理已分派总部立项审批",
    module: "headquarters",
    resource: "project",
    action: "approve",
  },
  {
    code: headquartersDraftPermission,
    name: "创建与编辑本人的总部项目草稿",
    module: "headquarters",
    resource: "project",
    action: "draft",
  },
  {
    code: headquartersAmountPermission,
    name: "填写与读取本人总部项目草稿金额",
    module: "headquarters",
    resource: "project",
    action: "amount",
  },
  {
    code: headquartersViewPermission,
    name: "查看总部项目台账",
    module: "headquarters",
    resource: "project",
    action: "view",
  },
  {
    code: headquartersScopePermission,
    name: "查看明确负责组织的总部项目",
    module: "headquarters",
    resource: "project",
    action: "scope",
  },
]
