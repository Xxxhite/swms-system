import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { HeadquartersApprovalRepository } from "./headquarters-approval.repository"
import {
  headquartersApprovePermission,
  headquartersDraftPermission,
  headquartersSubmitPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"

export class HeadquartersApprovalService {
  constructor(private readonly repository = new HeadquartersApprovalRepository()) {}

  private requireSubmit(actor: Actor) {
    requirePermission(actor, headquartersViewPermission)
    requirePermission(actor, headquartersDraftPermission)
    requirePermission(actor, headquartersSubmitPermission)
  }

  candidates(actor: Actor, id: number) {
    this.requireSubmit(actor)
    return this.repository.candidates(actor, id)
  }

  submit(actor: Actor, id: number, version: number, approverId: number) {
    this.requireSubmit(actor)
    return this.repository.submit(actor, id, version, approverId)
  }

  history(actor: Actor, id: number) {
    requirePermission(actor, headquartersViewPermission)
    return this.repository.history(actor, id)
  }

  inbox(actor: Actor, page = 1, status: "PENDING" | "APPROVED" | "REJECTED" = "PENDING") {
    requirePermission(actor, headquartersApprovePermission)
    return this.repository.inbox(actor, page, status)
  }

  decide(actor: Actor, id: number, version: number, approved: boolean, input?: string) {
    requirePermission(actor, headquartersApprovePermission)
    const comment = input?.trim() ?? ""
    if (!approved && !comment) throw AppError.badRequest("退回须填写意见")
    return this.repository.decide(actor, id, version, approved, comment)
  }
}
