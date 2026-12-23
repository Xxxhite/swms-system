import { and, eq } from "drizzle-orm"
import { db } from "@/db/index"
import {
  headquartersInstallments as installments,
  headquartersProjects as projects,
  userManagedOrgs,
} from "@/db/schema/index"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import {
  headquartersViewPermission,
  headquartersAmountPermission,
  headquartersReceivableViewPermission,
} from "../shared/headquarters-permissions"

export type HeadquartersFinanceQuery =
  typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function financeProject(
  q: HeadquartersFinanceQuery,
  id: number,
  actor: Actor,
  lock = false,
) {
  requirePermission(actor, headquartersViewPermission)
  requirePermission(actor, headquartersAmountPermission)
  requirePermission(actor, headquartersReceivableViewPermission)
  const query = q
    .select({
      id: projects.id,
      status: projects.status,
      version: projects.version,
      contractAmount: projects.contractAmount,
      effectiveReceivable: projects.effectiveReceivable,
      managerId: projects.managerId,
      directorId: projects.directorId,
      ownerOrgId: projects.ownerOrgId,
    })
    .from(projects)
    .where(eq(projects.id, id))
  const [p] = lock ? await query.for("update") : await query
  if (!p) throw AppError.notFound("项目分期不可见")
  if (actor.user.id !== p.managerId && actor.user.id !== p.directorId) {
    const [bound] = await q
      .select({ id: userManagedOrgs.orgId })
      .from(userManagedOrgs)
      .where(
        and(eq(userManagedOrgs.userId, actor.user.id), eq(userManagedOrgs.orgId, p.ownerOrgId)),
      )
    if (!bound) throw AppError.notFound("项目分期不可见")
  }
  return p
}

export async function activeInstallments(q: HeadquartersFinanceQuery, id: number) {
  return q
    .select({
      id: installments.id,
      name: installments.name,
      amount: installments.amount,
      dueDate: installments.dueDate,
      condition: installments.condition,
      isTail: installments.isTail,
      dueDateSetBy: installments.dueDateSetBy,
      dueDateSetAt: installments.dueDateSetAt,
    })
    .from(installments)
    .where(and(eq(installments.projectId, id), eq(installments.active, true)))
    .orderBy(installments.position, installments.id)
}
