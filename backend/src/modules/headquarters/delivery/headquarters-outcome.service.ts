import { sql } from "drizzle-orm"
import {
  headquartersProjectMembers as members,
  headquartersProjects as projects,
} from "@/db/schema/index"
import { AppError } from "@/utils/errors"

export function outcomeValues(
  kind: "QUANTITATIVE" | "QUALITATIVE",
  body: { quantity?: string; description?: string },
) {
  const description = body.description?.trim()
  const quantity = body.quantity
  if (kind === "QUANTITATIVE") {
    if (
      body.description !== undefined ||
      quantity === undefined ||
      !/^(?:0|[1-9][0-9]{0,9})(?:[.][0-9]{1,2})?$/.test(quantity)
    )
      throw AppError.badRequest("定量成果须填写非负数量，最多两位小数")
  } else if (!description || quantity !== undefined)
    throw AppError.badRequest("定性成果须填写事实描述")
  return { quantity: quantity ?? null, description: description ?? null }
}

export const headquartersOutcomeMemberScope = (actorId: number) => sql`
  (${projects.managerId} = ${actorId} or exists (
    select 1 from ${members} where ${members.projectId} = ${projects.id} and ${members.userId} = ${actorId}
  ))`
