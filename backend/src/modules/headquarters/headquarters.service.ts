import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { headquartersScopePermission, headquartersViewPermission } from "./headquarters-permissions"
import { HeadquartersRepository } from "./headquarters.repository"
import type { HeadquartersQuery } from "./headquarters.validation"

export class HeadquartersService {
  constructor(private readonly repository = new HeadquartersRepository()) {}

  async list(actor: Actor, query: HeadquartersQuery) {
    requirePermission(actor, headquartersViewPermission)
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo)
      throw AppError.badRequest("开始日期不能晚于结束日期")
    const managedOrgIds = actor.profile.permissions.includes(headquartersScopePermission)
      ? actor.profile.managedOrgIds
      : []
    return this.repository.list(actor.user.id, managedOrgIds, query)
  }
}
