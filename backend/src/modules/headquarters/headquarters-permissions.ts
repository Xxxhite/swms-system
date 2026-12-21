export const headquartersViewPermission = "headquarters:project:view"
export const headquartersScopePermission = "headquarters:project:scope"

export const headquartersDraftPermission = "headquarters:project:draft"
export const headquartersAmountPermission = "headquarters:project:amount"

export const headquartersPermissionEntries = [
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
