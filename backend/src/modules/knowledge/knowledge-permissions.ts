export const knowledgeView = "knowledge:view"
export const knowledgeDownload = "knowledge:document:download"
export const knowledgeCategoryMaintain = "knowledge:category:maintain"
export const knowledgeDocumentMaintain = "knowledge:document:maintain"
export const knowledgeReview = "knowledge:change:approve"
export const knowledgePermissions = [
  {
    code: knowledgeCategoryMaintain,
    name: "维护本人所属的知识分类",
    module: "knowledge",
    resource: "category",
    action: "maintain",
  },
  {
    code: knowledgeDocumentMaintain,
    name: "维护本组织知识资料与版本",
    module: "knowledge",
    resource: "document",
    action: "maintain",
  },
  {
    code: knowledgeReview,
    name: "处理本人明确分派的知识审批",
    module: "knowledge",
    resource: "change",
    action: "approve",
  },
]
