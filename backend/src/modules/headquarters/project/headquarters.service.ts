import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import {
  headquartersAmountPermission,
  headquartersDraftPermission,
  headquartersScopePermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { HeadquartersRepository } from "./headquarters.repository"
import type { HeadquartersDraft, HeadquartersQuery } from "./headquarters.validation"

export class HeadquartersService {
  constructor(private readonly repository = new HeadquartersRepository()) {}

  async list(actor: Actor, query: HeadquartersQuery) {
    requirePermission(actor, headquartersViewPermission)
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo)
      throw AppError.badRequest("开始日期不能晚于结束日期")
    const managedOrgIds = actor.profile.permissions.includes(headquartersScopePermission)
      ? actor.profile.managedOrgIds
      : []
    return this.repository.list(
      actor.user.id,
      managedOrgIds,
      query,
      actor.profile.permissions.includes(headquartersDraftPermission),
      actor,
    )
  }

  private requireDraft(actor: Actor) {
    requirePermission(actor, headquartersViewPermission)
    requirePermission(actor, headquartersDraftPermission)
  }

  private async draftValues(actor: Actor, input: HeadquartersDraft): Promise<HeadquartersDraft> {
    const { contractAmount, ...draft } = input
    if (contractAmount !== undefined) requirePermission(actor, headquartersAmountPermission)
    const name = draft.name.trim()
    if (!name) throw AppError.badRequest("请输入项目名称")
    if (draft.startDate && draft.endDate && draft.startDate > draft.endDate)
      throw AppError.badRequest("开始日期不能晚于结束日期")
    const districtCode = draft.districtCode?.trim() || null
    if (districtCode && !(await this.repository.activeDistrict(districtCode)))
      throw AppError.badRequest("请选择有效区县")
    return {
      ...draft,
      name,
      districtCode,
      signingEntity: draft.signingEntity?.trim() || null,
      partnerNameSnapshot: draft.partnerNameSnapshot?.trim() || null,
      purpose: draft.purpose?.trim() || null,
      ...(contractAmount !== undefined ? { contractAmount } : {}),
    }
  }

  async createDraft(actor: Actor, draft: HeadquartersDraft) {
    this.requireDraft(actor)
    const org = actor.profile.orgId
    if (!org || !(await this.repository.activeOrganization(org)))
      throw AppError.forbidden("请先为当前账号配置启用的任职组织")
    const code = "HQ-" + crypto.randomUUID().replaceAll("-", "").slice(0, 24).toUpperCase()
    return this.repository.createDraft(actor, org, code, await this.draftValues(actor, draft))
  }

  async getDraft(actor: Actor, id: number) {
    this.requireDraft(actor)
    const row = await this.repository.getDraft(
      actor.user.id,
      id,
      actor.profile.permissions.includes(headquartersAmountPermission),
    )
    if (!row) throw AppError.notFound("可编辑草稿不存在")
    const { partnerId, ...result } = row
    const visible =
      partnerId !== null && actor.profile.permissions.includes("resource:view")
        ? await this.repository.visiblePartner(actor, partnerId)
        : undefined
    return {
      ...result,
      partnerLinked: partnerId !== null,
      ...(visible === undefined ? {} : { partnerId: visible }),
    }
  }

  partnerOptions(actor: Actor, query: { keyword?: string }) {
    this.requireDraft(actor)
    requirePermission(actor, "resource:view")
    return this.repository.partnerOptions(actor, query.keyword)
  }

  async updateDraft(actor: Actor, id: number, version: number, draft: HeadquartersDraft) {
    const row = await this.getDraft(actor, id)
    if (
      row.version !== version ||
      !(await this.repository.updateDraft(actor, id, version, await this.draftValues(actor, draft)))
    )
      throw AppError.conflict("草稿已更新，请重新打开后再保存")
    return { id, version: version + 1 }
  }
}
