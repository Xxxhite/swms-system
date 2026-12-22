import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import {
  headquartersPlanPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { HeadquartersPlanRepository } from "./headquarters-plan.repository"
import type { HeadquartersPlanDraft } from "./headquarters-plan.validation"

export class HeadquartersPlanService {
  constructor(private readonly repository = new HeadquartersPlanRepository()) {}
  get(actor: Actor, id: number) {
    requirePermission(actor, headquartersViewPermission)
    return this.repository.get(
      actor.user.id,
      actor.profile.permissions.includes(headquartersPlanPermission),
      id,
    )
  }
  save(actor: Actor, id: number, draft: HeadquartersPlanDraft) {
    requirePermission(actor, headquartersViewPermission)
    requirePermission(actor, headquartersPlanPermission)
    const milestones = draft.milestones.map((item) => ({ ...item, title: item.title.trim() }))
    if (milestones.some((item) => !item.title)) throw AppError.badRequest("请输入里程碑名称")
    milestones.sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    return this.repository.save(actor.user.id, id, {
      ...draft,
      summary: draft.summary.trim(),
      milestones,
    })
  }
  confirm(actor: Actor, id: number, version: number) {
    requirePermission(actor, headquartersViewPermission)
    requirePermission(actor, headquartersPlanPermission)
    return this.repository.confirm(actor.user.id, id, version)
  }
}
