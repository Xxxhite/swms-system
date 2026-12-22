import type { RouteRecordRaw } from 'vue-router'

import { PERM } from '@/api/permissions'

/** 菜单节点：既是侧边菜单的数据源，也是动态路由的来源 */
export interface MenuNode {
    path: string
    title: string
    icon?: string
    /** 功能权限码；不填表示任何登录用户都能看到 */
    permission?: string
    alternatePermission?: string
    alternatePermissions?: string[]
    requiredPermissions?: string[]
    permissionGroups?: string[][]
    children?: MenuNode[]
}

/**
 * 业务菜单树，统一提供侧栏、工作台快捷入口及动态路由的数据源。
 * 菜单对应的页面组件由 menuToRoutes 指定。
 */
export const menuTree: MenuNode[] = [
    {
        path: '/service',
        title: '服务管理',
        icon: 'Briefcase',
        children: [
            {
                path: '/service/contract-package-projects',
                title: '合同包项目管理',
                icon: 'FolderOpened',
                permission: PERM.PROJECT_RECORD_VIEW,
            },
            {
                path: '/service/plans',
                title: '阶段计划',
                icon: 'Calendar',
                permission: PERM.PLAN_VIEW,
            },
            {
                path: '/activity',
                title: '服务任务',
                icon: 'List',
                permission: PERM.ACTIVITY,
                alternatePermission: PERM.EXECUTION_VIEW,
            },
            {
                path: '/service/records',
                title: '服务档案',
                icon: 'DocumentChecked',
                permission: PERM.MONTHLY_VIEW,
            },
            {
                path: '/service/approvals',
                title: '档案审批',
                icon: 'Finished',
                permission: PERM.MONTHLY_APPROVE,
            },
            {
                path: '/service/monitor',
                title: '指标监测',
                icon: 'DataLine',
                permission: PERM.SERVICE_MONITOR,
            },
            {
                path: '/service/management-followups',
                title: '管理跟进',
                icon: 'Flag',
                permission: PERM.MANAGEMENT_VIEW,
            },
        ],
    },
    {
        path: '/headquarters',
        title: '总部项目管理',
        icon: 'OfficeBuilding',
        children: [
            {
                path: '/headquarters/projects',
                title: '总部项目台账',
                icon: 'FolderOpened',
                permission: 'headquarters:project:view',
            },
            {
                path: '/headquarters/approvals',
                title: '项目审批',
                icon: 'Finished',
                permissionGroups: [
                    ['headquarters:project:approve'],
                    ['headquarters:project:view', 'headquarters:project:outcome-review'],
                    ['headquarters:project:view', 'headquarters:project:change-review'],
                    [
                        'headquarters:project:view',
                        'headquarters:project:closure-review',
                        'headquarters:project:amount',
                    ],
                    ['headquarters:project:view', 'headquarters:project:terminate-review'],
                    ['headquarters:project:view', 'headquarters:project:receipt-review'],
                ],
            },
            {
                path: '/headquarters/delivery',
                title: '计划与成果',
                icon: 'Calendar',
                permission: 'headquarters:project:view',
            },
            {
                path: '/headquarters/closure',
                title: '履约与结项',
                icon: 'DocumentChecked',
                permission: 'headquarters:project:view',
            },
            {
                path: '/headquarters/finance',
                title: '应收与回款',
                icon: 'Money',
                requiredPermissions: [
                    'headquarters:project:view',
                    'headquarters:project:amount',
                    'headquarters:project:receivable-view',
                ],
            },
        ],
    },
    { path: '/resource', title: '资源管理', icon: 'Collection', permission: PERM.RESOURCE },
    { path: '/analysis', title: '数据分析', icon: 'DataAnalysis', permission: PERM.ANALYSIS },
    { path: '/knowledge', title: '知识管理', icon: 'Reading', permission: PERM.KNOWLEDGE },
    {
        path: '/system',
        title: '系统管理',
        icon: 'Setting',
        permission: PERM.SYSTEM,
        children: [
            {
                path: '/system/organizations',
                title: '组织管理',
                icon: 'Connection',
                permission: PERM.ORG_MANAGE,
            },
            { path: '/system/users', title: '人员管理', icon: 'User', permission: PERM.USER_VIEW },
            {
                path: '/system/registrations',
                title: '注册审核',
                icon: 'Checked',
                permission: PERM.REGISTRATION_VIEW,
            },
            { path: '/system/roles', title: '角色权限', icon: 'Key', permission: PERM.ROLE_MANAGE },
            { path: '/system/logs', title: '操作日志', icon: 'Tickets', permission: PERM.LOG_VIEW },
        ],
    },
]

/** 按权限递归过滤菜单并创建节点副本；无可见子节点的分组一并移除 */
export function filterMenuTree(nodes: MenuNode[], permissions: string[]): MenuNode[] {
    const result: MenuNode[] = []
    for (const node of nodes) {
        if (
            node.permission &&
            !permissions.includes(node.permission) &&
            !(node.alternatePermission && permissions.includes(node.alternatePermission)) &&
            !node.alternatePermissions?.some((permission) => permissions.includes(permission))
        )
            continue

        if (node.requiredPermissions?.some((permission) => !permissions.includes(permission)))
            continue
        if (
            node.permissionGroups &&
            !node.permissionGroups.some((group) =>
                group.every((permission) => permissions.includes(permission)),
            )
        )
            continue
        if (node.children?.length) {
            const children = filterMenuTree(node.children, permissions)
            if (!children.length) continue
            result.push({ ...node, children })
        } else {
            result.push({ ...node })
        }
    }
    return result
}

/**
 * 菜单树拍平成路由：嵌套菜单在侧边栏保留层级，但路由全部挂成布局的一级子路由，
 * 上级标题保存在 meta.parents 中，供面包屑展示，无需嵌套页面容器。
 */
function flattenMenu(
    nodes: MenuNode[],
    parents: string[] = [],
): Array<{ node: MenuNode; parents: string[] }> {
    const flat: Array<{ node: MenuNode; parents: string[] }> = []
    for (const node of nodes) {
        flat.push({ node, parents })
        if (node.children?.length) {
            flat.push(...flattenMenu(node.children, [...parents, node.title]))
        }
    }
    return flat
}

/** 为每个可见菜单节点生成路由；业务页面接入时在此替换对应占位组件。 */
export function menuToRoutes(nodes: MenuNode[]): RouteRecordRaw[] {
    const pages: Record<string, RouteRecordRaw['component']> = {
        '/activity': () => import('@/views/service/tasks/index.vue'),
        '/service/management-followups': () =>
            import('@/views/service/management-followups/index.vue'),
        '/service/plans': () => import('@/views/service/plans/index.vue'),
        '/resource': () => import('@/views/resource/index.vue'),
        '/headquarters/projects': () => import('@/views/headquarters/projects/index.vue'),
        '/headquarters/approvals': () => import('@/views/headquarters/approvals/index.vue'),
        '/headquarters/delivery': () => import('@/views/headquarters/delivery/index.vue'),
        '/headquarters/closure': () => import('@/views/headquarters/closure/index.vue'),
        '/headquarters/finance': () => import('@/views/headquarters/finance/index.vue'),
        '/service/contract-package-projects': () =>
            import('@/views/service/contract-package-projects/index.vue'),
        '/service/monitor': () => import('@/views/service/monitor/index.vue'),
        '/service/records': () => import('@/views/service/records/index.vue'),
        '/service/approvals': () => import('@/views/service/approvals/index.vue'),
        '/analysis': () => import('@/views/analysis/index.vue'),
        '/knowledge': () => import('@/views/knowledge/index.vue'),
        '/system/organizations': () => import('@/views/system/organizations/index.vue'),
        '/system/users': () => import('@/views/system/users/index.vue'),
        '/system/registrations': () => import('@/views/system/registrations/index.vue'),
        '/system/roles': () => import('@/views/system/roles/index.vue'),
        '/system/logs': () => import('@/views/system/logs/index.vue'),
    }
    const routes: RouteRecordRaw[] = flattenMenu(nodes).map(({ node, parents }) => ({
        path: node.path,
        name: `menu:${node.path}`,
        component: pages[node.path] ?? (() => import('@/views/placeholder/ModulePlaceholder.vue')),
        meta: { title: node.title, parents },
    }))
    if (routes.some((route) => route.path === '/service/contract-package-projects'))
        routes.push({
            path: '/service/contract-package-projects/:id',
            name: 'ProjectDetail',
            component: () => import('@/views/service/contract-package-projects/detail.vue'),
            meta: { title: '项目详情', parents: ['服务管理', '合同包项目管理'] },
        })
    const hq = nodes.find((node) => node.path === '/headquarters')
    if (hq?.children?.length) {
        const group = routes.find((r) => r.path === '/headquarters')
        if (group) group.redirect = hq.children[0]!.path
        routes.push({
            path: '/project',
            redirect: (to) => ({ path: hq.children![0]!.path, query: to.query, hash: to.hash }),
        })
    }
    if (routes.some((r) => r.path === '/headquarters/projects')) {
        for (const [section, title] of [
            ['overview', '项目概况'],
            ['delivery', '计划与成果'],
            ['closure', '履约与结项'],
            ['finance', '应收与回款'],
        ] as const)
            routes.push({
                path: '/headquarters/projects/:id/' + section,
                name: 'Headquarters:' + section,
                component: () => import('@/views/headquarters/projects/detail.vue'),
                meta: { title, parents: ['总部项目管理', '总部项目台账'] },
            })
    }
    if (routes.some((r) => r.path === '/resource'))
        routes.push({
            path: '/resource/:id',
            name: 'ResourceDetail',
            component: () => import('@/views/resource/detail.vue'),
            meta: { title: '资源详情', parents: ['资源管理'] },
        })
    if (routes.some((r) => r.path === '/activity'))
        routes.push({
            path: '/activity/:id',
            name: 'TaskDetail',
            component: () => import('@/views/service/tasks/detail.vue'),
            meta: { title: '任务详情', parents: ['服务管理', '服务任务'] },
        })
    if (routes.some((r) => r.path === '/service/plans'))
        routes.push({
            path: '/service/plans/:id',
            name: 'PlanDetail',
            component: () => import('@/views/service/plans/detail.vue'),
            meta: { title: '计划详情', parents: ['服务管理', '阶段计划'] },
        })
    const aliases: Array<[string, string]> = [
        ['/service/monthly-reports', '/service/records'],
        ['/service/archive', '/service/records'],
        ...['activity', 'volunteer', 'record', 'visit', 'consult', 'meeting', 'monthly'].map(
            (kind): [string, string] => [`/service/archive/${kind}`, '/service/records'],
        ),
        ['/approvals', '/service/approvals'],
        ['/service/approval', '/service/approvals'],
    ]
    for (const [path, redirect] of aliases)
        if (routes.some((r) => r.path === redirect)) routes.push({ path, redirect })
    if (routes.some((r) => r.path === '/service/contract-package-projects'))
        routes.push({
            path: '/project/:id',
            redirect: (to) => `/service/contract-package-projects/${String(to.params.id)}`,
        })
    return routes
}

/** 不需要登录的路由 */
export const publicRoutes: RouteRecordRaw[] = [
    {
        path: '/participation',
        name: 'Participation',
        component: () => import('@/views/participation/index.vue'),
        meta: { title: '参与确认', public: true },
    },
    {
        path: '/register',
        name: 'Register',
        component: () => import('@/views/register/index.vue'),
        meta: { title: '员工注册', public: true },
    },
    {
        path: '/account-status',
        name: 'AccountStatus',
        component: () => import('@/views/account-status/index.vue'),
        meta: { title: '注册审核状态' },
    },
    {
        path: '/login',
        name: 'Login',
        component: () => import('@/views/login/index.vue'),
        meta: { title: '登录', public: true },
    },
    {
        path: '/test',
        name: 'TestPage',
        component: () => import('@/views/test/index.vue'),
        meta: { title: '测试页', public: true },
    },
]

export const LAYOUT_NAME = 'Layout'

/** 旧现场地址沿用原权限，统一进入服务任务。 */
export function executionRoutes(permissions: string[]): RouteRecordRaw[] {
    if (!permissions.includes(PERM.EXECUTION_VIEW)) return []
    const routes: RouteRecordRaw[] = [
        { path: '/field', redirect: '/field/tasks' },
        { path: '/field/tasks', redirect: { path: '/activity', query: { view: 'mine' } } },
        {
            path: '/field/tasks/:id',
            redirect: (to) => ({ path: `/activity/${to.params.id}`, query: { view: 'mine' } }),
        },
    ]
    if (permissions.includes(PERM.EXCEPTION_VIEW))
        routes.push({
            path: '/activity/exceptions',
            alias: '/field/exceptions',
            name: 'FieldExceptions',
            component: () => import('@/views/service/tasks/exceptions.vue'),
            meta: { title: '异常与核验', parents: ['服务管理', '服务任务'] },
        })
    return routes
}
