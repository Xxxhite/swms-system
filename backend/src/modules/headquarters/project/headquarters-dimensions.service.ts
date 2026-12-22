import { brands, serviceFields, subFields } from "@/modules/identity/identity.constants"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import {
  headquartersDimensionsPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import {
  HeadquartersDimensionsRepository,
  type HeadquartersDimensionsInput,
} from "./headquarters-dimensions.repository"

export class HeadquartersDimensionsService {
  constructor(private readonly repository = new HeadquartersDimensionsRepository()) {}

  private authorize(actor: Actor) {
    requirePermission(actor, headquartersViewPermission)
    requirePermission(actor, headquartersDimensionsPermission)
  }

  options(actor: Actor) {
    requirePermission(actor, headquartersViewPermission)
    return { serviceFields, objectTypes: subFields, brands }
  }

  get(actor: Actor, id: number) {
    this.authorize(actor)
    return this.repository.get(actor.user.id, id)
  }

  update(actor: Actor, id: number, input: HeadquartersDimensionsInput) {
    this.authorize(actor)
    if (
      input.serviceFieldCode !== null &&
      !serviceFields.some((item) => item.code === input.serviceFieldCode)
    )
      throw AppError.badRequest("服务领域不合法")
    for (const [codes, dictionary, label] of [
      [input.objectCodes, subFields, "服务对象"],
      [input.brandCodes, brands, "品牌"],
    ] as const) {
      if (
        new Set(codes).size !== codes.length ||
        codes.some((code) => !dictionary.some((d) => d.code === code))
      )
        throw AppError.badRequest(label + "不合法或重复")
    }
    return this.repository.update(actor.user.id, id, input)
  }
}
