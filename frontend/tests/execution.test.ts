import { describe, expect, test } from 'bun:test'
import { createRouter, createMemoryHistory } from 'vue-router'
import { captureLocation } from '../src/utils/geolocation'
import { createParticipationClient } from '../src/api/modules/service/participation-client'
import {
    executionRoutes,
    LAYOUT_NAME,
    filterMenuTree,
    menuTree,
    menuToRoutes,
    publicRoutes,
} from '../src/router/routes'
import { PERM } from '../src/api/permissions'

describe('执行登记与原公开确认', () => {
    test('一次主动定位使用高精度、零缓存，保留拒绝和超时状态', async () => {
        let options: PositionOptions | undefined
        const sample = await captureLocation({
            getCurrentPosition(success, _error, settings) {
                options = settings
                success({
                    coords: { latitude: 23, longitude: 113, accuracy: 20 },
                    timestamp: 1793664000000,
                } as GeolocationPosition)
            },
        })
        expect(sample.status).toBe('OK')
        expect(options).toEqual({ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 })
        for (const [code, status] of [
            [1, 'DENIED'],
            [2, 'UNAVAILABLE'],
            [3, 'TIMEOUT'],
        ] as const) {
            expect(
                (
                    await captureLocation({
                        getCurrentPosition(_success, error) {
                            error?.({ code } as GeolocationPositionError)
                        },
                    })
                ).status,
            ).toBe(status)
        }
    })
    test('公开错误不携带员工令牌，保留员工存储及会话', async () => {
        let message = '',
            authorization: unknown = 'unset'
        const client = createParticipationClient(
            '/api',
            (value) => {
                message = value
            },
            async (config) => {
                authorization = config.headers.Authorization
                return {
                    config,
                    status: 200,
                    statusText: '',
                    headers: {},
                    data: { code: 2001, message: '参与卡已过期', data: null },
                }
            },
        )
        let failure: unknown
        try {
            await client.post('/execution/participation/resolve', { token: 'a'.repeat(43) })
        } catch (error) {
            failure = error
        }
        expect(failure).toBeInstanceOf(Error)
        expect(authorization).toBeUndefined()
        expect(message).toBe('参与卡已过期')
    })
    test('执行任务使用统一布局，旧地址和核验入口按权限装配并清理', () => {
        expect(executionRoutes([])).toEqual([])
        const permissions = [PERM.EXECUTION_VIEW, PERM.EXCEPTION_VIEW]
        const menus = filterMenuTree(menuTree, permissions)
        expect(menus[0]?.children?.map((item) => item.title)).toEqual(['服务任务'])
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                ...publicRoutes,
                {
                    path: '/',
                    name: LAYOUT_NAME,
                    children: [...menuToRoutes(menus), ...executionRoutes(permissions)],
                },
            ],
        })
        expect(router.resolve('/activity/12').name).toBe('TaskDetail')
        expect(router.resolve('/field/tasks/12').matched.some((record) => record.redirect)).toBe(
            true,
        )
        expect(router.resolve('/field/exceptions').name).toBe('FieldExceptions')
        router.removeRoute(LAYOUT_NAME)
        expect(router.hasRoute('TaskDetail')).toBe(false)
        expect(router.hasRoute('FieldExceptions')).toBe(false)
        expect(router.resolve('/participation').meta.public).toBe(true)
    })
})
