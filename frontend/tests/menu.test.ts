import { describe, expect, test } from 'bun:test'

import { PERM } from '../src/api/permissions'
import { filterMenuTree, menuTree, menuToRoutes } from '../src/router/routes'

describe('菜单权限', () => {
    test('社工只看到服务档案和知识管理，不注册系统管理路由', () => {
        const menu = filterMenuTree(menuTree, [PERM.MONTHLY_VIEW, PERM.KNOWLEDGE])
        expect(menu.map((item) => item.path)).toEqual(['/service', '/knowledge'])
        expect(menu[0]?.children?.map((item) => item.path)).toEqual(['/service/records'])
        expect(menu[0]?.children?.[0]?.title).toBe('服务档案')
        const paths = menuToRoutes(menu).map((route) => route.path)
        expect(paths).not.toContain('/service/archive/case')
        expect(paths).not.toContain('/service/archive/group')
        expect(paths).toContain('/service/records')
        expect(menu[0]?.children?.some((m) => m.path === '/service/monthly-reports')).toBe(false)
        expect(paths).not.toContain('/system')
    })

    test('没有权限时不留下空父菜单', () => {
        expect(filterMenuTree(menuTree, [])).toEqual([])
    })

    test('过滤角色菜单不会修改原始菜单树', () => {
        const original = structuredClone(menuTree)
        filterMenuTree(menuTree, [PERM.KNOWLEDGE])
        expect(menuTree).toEqual(original)
    })
})

test('资源详情只随资源入口注册，联系人动作不单独开放菜单', () => {
    const allowed = menuToRoutes(filterMenuTree(menuTree, [PERM.RESOURCE]))
    expect(allowed.map((r) => r.path)).toContain('/resource/:id')
    expect(
        menuToRoutes(filterMenuTree(menuTree, [PERM.RESOURCE_CONTACT_VIEW])).map((r) => r.path),
    ).not.toContain('/resource/:id')
})

test('总部详情与审批路径独立，旧合同包详情兼容路径不冲突', () => {
    const allowed = menuToRoutes(filterMenuTree(menuTree, ['headquarters:project:view']))
    expect(allowed.map((r) => r.path)).toContain('/headquarters/projects/:id/overview')
    expect(allowed.map((r) => r.path)).toContain('/headquarters/projects/:id/delivery')
    expect(allowed.map((r) => r.path)).toContain('/headquarters/projects/:id/closure')
    expect(allowed.map((r) => r.path)).toContain('/headquarters/projects/:id/finance')
    expect(allowed.map((r) => r.path)).not.toContain('/project/:id')
    const approvals = menuToRoutes(filterMenuTree(menuTree, ['headquarters:project:approve']))
    expect(approvals.map((r) => r.path)).toContain('/headquarters/approvals')
    const combined = menuToRoutes(
        filterMenuTree(menuTree, [PERM.PROJECT_RECORD_VIEW, 'headquarters:project:view']),
    )
    expect(combined.map((r) => r.path)).toContain('/project/:id')
    expect(combined.map((r) => r.path)).toContain('/headquarters/projects/:id/overview')
    const denied = menuToRoutes(filterMenuTree(menuTree, [PERM.KNOWLEDGE]))
    expect(denied.map((r) => r.path)).not.toContain('/headquarters/approvals')
})

test('总部二级工作区按职责注册，财务须同时具有金额和应收权限', () => {
    const admin = filterMenuTree(menuTree, [
        'headquarters:project:view',
        'headquarters:project:approve',
        'headquarters:project:amount',
        'headquarters:project:receivable-view',
    ])
    expect(admin.find((m) => m.path === '/headquarters')?.children?.map((m) => m.path)).toEqual([
        '/headquarters/projects',
        '/headquarters/approvals',
        '/headquarters/delivery',
        '/headquarters/closure',
        '/headquarters/finance',
    ])
    const manager = filterMenuTree(menuTree, [
        'headquarters:project:view',
        'headquarters:project:amount',
    ])
    expect(manager.find((m) => m.path === '/headquarters')?.children?.map((m) => m.path)).toEqual([
        '/headquarters/projects',
        '/headquarters/delivery',
        '/headquarters/closure',
    ])
    const reviewer = filterMenuTree(menuTree, ['headquarters:project:approve'])
    expect(reviewer.find((m) => m.path === '/headquarters')?.children?.map((m) => m.path)).toEqual([
        '/headquarters/approvals',
    ])
    const outcomeReviewer = filterMenuTree(menuTree, [
        'headquarters:project:view',
        'headquarters:project:outcome-review',
    ])
    expect(
        outcomeReviewer.find((m) => m.path === '/headquarters')?.children?.map((m) => m.path),
    ).toContain('/headquarters/approvals')
    expect(menuToRoutes(admin).map((r) => r.path)).toContain('/project')
})
