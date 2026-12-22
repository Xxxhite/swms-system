import { requirePermission, type Actor } from "@/utils/authorization"
import {
  headquartersMembersPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import {
  HeadquartersMembersRepository,
  type HeadquartersMembershipInput,
} from "./headquarters-members.repository"

export class HeadquartersMembersService {
  constructor(private readonly repository = new HeadquartersMembersRepository()) {}

  private authorize(actor: Actor) {
    requirePermission(actor, headquartersViewPermission)
    requirePermission(actor, headquartersMembersPermission)
  }

  get(actor: Actor, id: number) {
    this.authorize(actor)
    return this.repository.get(actor.user.id, id)
  }

  update(actor: Actor, id: number, input: HeadquartersMembershipInput) {
    this.authorize(actor)
    return this.repository.update(actor.user.id, id, input)
  }
}
