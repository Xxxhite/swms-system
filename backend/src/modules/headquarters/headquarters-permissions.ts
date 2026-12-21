export const headquartersViewPermission = "headquarters:project:view"
export const headquartersScopePermission = "headquarters:project:scope"

export const headquartersPermissionEntries = [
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
