import type { TagProps } from 'element-plus'

export const warningLabels = {
    green: '已达标',
    yellow: '黄色预警',
    orange: '橙色预警',
    red: '红色预警',
}

// 文案由各业务模块提供，同一含义在不同列表使用相同的颜色。
const tones: Record<string, TagProps['type']> = {
    启用: 'success',
    已启用: 'success',
    使用中: 'success',
    已通过: 'success',
    已发布: 'success',
    已完成: 'success',
    已达标: 'success',
    待审批: 'warning',
    审批中: 'warning',
    待审核: 'warning',
    待登记: 'warning',
    待提交: 'warning',
    黄色预警: 'warning',
    橙色预警: 'warning',
    已逾期: 'warning',
    已退回: 'danger',
    待更正: 'danger',
    红色预警: 'danger',
    待开展: 'primary',
    进行中: 'primary',
}
export function statusTag(label: string | undefined) {
    return tones[label ?? ''] ?? 'info'
}
