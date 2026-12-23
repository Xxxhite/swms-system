import { describe, expect, test } from 'bun:test'
import { PERM } from '../src/api/permissions'
import { filterMenuTree, menuToRoutes, menuTree } from '../src/router/routes'
describe('B5职责入口隔离', () => {
    test('维护动作不能单独注册管理跟进页面，查看动作可打开页面', () => {
        const paths = (permissions: string[]) =>
            menuToRoutes(filterMenuTree(menuTree, permissions)).map((r) => r.path)
        expect(paths([PERM.MANAGEMENT_MANAGE])).not.toContain('/service/management-followups')
        expect(paths([PERM.MANAGEMENT_VIEW])).toContain('/service/management-followups')
        expect(paths([])).not.toContain('/service/management-followups')
    })
    test('服务管理权限不推导出系统人员管理权限', () => {
        const paths = menuToRoutes(filterMenuTree(menuTree, [PERM.MANAGEMENT_VIEW])).map(
            (r) => r.path,
        )
        expect(paths).toContain('/service/management-followups')
        expect(paths).not.toContain('/system/users')
    })
})
