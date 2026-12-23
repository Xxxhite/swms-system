import type { Database } from "@/modules/identity/identity.repository"
import { IdentityRepository } from "@/modules/identity/identity.repository"
import { IdentityService } from "@/modules/identity/identity.service"
import { ContractPackageRepository } from "@/modules/contract-package/contract-package.repository"
import { ContractPackageService } from "@/modules/contract-package/contract-package.service"
import { ServiceRecordService } from "@/modules/service-record/service-record.service"
import { ServiceRecordChangeService } from "@/modules/service-record/service-record-change.service"
import { ApprovalService } from "@/modules/approval/approval.service"
import { FileService } from "@/modules/file/file.service"
import { subtractMonths } from "@/modules/service-record/indicator-calculation"
import { samplePdf } from "./pdf"
import type { seedDemoPeople } from "./people"

export async function seedBaseContracts(
  tx: Database,
  { today, orgs, ids, users }: Awaited<ReturnType<typeof seedDemoPeople>>,
  uploadDir: string,
) {
  const identities = new IdentityService(new IdentityRepository(tx))
  const repository = new ContractPackageRepository(tx)
  const projects = new ContractPackageService(repository)
  const records = new ServiceRecordService(repository)
  const changes = new ServiceRecordChangeService(repository)
  const approvals = new ApprovalService(repository)
  const files = new FileService(repository, uploadDir)
  const approved: Array<{ id: number; username: string }> = []
  const decide = async (recordId: number, username: string, approve: boolean) => {
    const applicant = users.find((u) => u.username === username)!
    const actor = await identities.actor(applicant.supervisorId!)
    const task = (await approvals.tasks(actor, { status: "PENDING", pageSize: 100 })).list.find(
      (t) =>
        t.instance?.businessSnapshot &&
        (t.instance.businessSnapshot as { reportId?: number }).reportId === recordId,
    )
    if (!task) throw new Error("测试审批待办未生成")
    await approvals.decide(
      actor,
      task.id,
      task.version,
      approve,
      approve ? "测试核验通过" : "测试驳回：请补充服务说明",
    )
  }
  const definitions = [
    {
      name: "馨守护·社区未成年人支持（测试）",
      manager: "project_manager",
      senior: "supervisor",
      supervisor: "supervisor",
      teams: ["demo-team-a"],
      reporters: ["social"],
      field: "社区建设",
      sub: ["未成年人保护", "志愿者服务"],
      brands: ["馨守护", "馨+"],
      months: 5,
      area: "福田区",
    },
    {
      name: "馨起点·新就业群体服务（测试）",
      manager: "project_manager",
      senior: "department",
      supervisor: "supervisor",
      teams: ["demo-team-b"],
      reporters: ["other_social"],
      field: "就业援助",
      sub: ["新就业群体服务"],
      brands: ["馨起点"],
      months: 10,
      area: "南山区",
    },
    {
      name: "馨生活·长者与家庭支持（测试）",
      manager: "manager_b",
      senior: "senior_director",
      supervisor: null,
      teams: ["demo-team-c", "demo-team-d"],
      reporters: ["social_c", "social_d"],
      field: "婚姻家庭",
      sub: ["长者服务", "妇女家庭服务"],
      brands: ["馨生活", "馨生剧团"],
      months: 2,
      area: "罗湖区",
    },
    {
      name: "心理服务筹备合同包（测试）",
      manager: "project_manager",
      senior: "supervisor",
      supervisor: null,
      teams: [],
      reporters: [],
      field: "其他-心理服务",
      sub: [],
      brands: [],
      months: 12,
      area: "宝安区",
    },
  ]
  for (const [projectIndex, definition] of definitions.entries()) {
    const actor = await identities.actor(ids.get(definition.manager)!)
    const startDate = subtractMonths(today, 6),
      endDate = subtractMonths(today, -definition.months)
    const code = `DEMO3-${projectIndex + 1}`
    const { id } = await projects.create(actor, {
      code,
      name: definition.name,
      category: "CONTRACT_PACKAGE",
      ownerOrgId: orgs.get(projectIndex === 2 ? "demo-other" : "demo-service")!,
      directorId: ids.get(definition.manager)!,
      seniorDirectorId: ids.get(definition.senior)!,
      supervisorId: definition.supervisor ? ids.get(definition.supervisor)! : null,
      serviceFieldCode: definition.field,
      subFieldCodes: definition.sub,
      brandCodes: definition.brands,
    })
    const detail = () => projects.detail(actor, id)
    await projects.contract(
      actor,
      id,
      {
        contractNo: `TEST-CONTRACT-${projectIndex + 1}`,
        partnerName: `虚构合作单位${projectIndex + 1}（测试）`,
        quickResource: {
          name: `虚构合作单位${projectIndex + 1}（测试）`,
          unitType: "测试单位",
          region: definition.area,
          regionCode: ["440304", "440305", "440303", "440306"][projectIndex],
          ownerOrgId: actor.user.orgId!,
          maintainerId: actor.user.id,
          requestKey: `demo-resource-${projectIndex}`,
        },
        startDate,
        endDate,
        amount: `${(projectIndex + 1) * 150000}.00`,
        serviceArea: definition.area,
        regionCode: ["440304", "440305", "440303", "440306"][projectIndex],
        note: "全为虚构测试资料，用于系统功能验证",
      },
      (await detail()).version,
    )
    await projects.points(
      actor,
      id,
      [1, 2].map((n) => ({
        name: `${definition.area}测试服务点${n}`,
        address: `${definition.area}虚构测试路${n}号`,
        regionCode: ["440304", "440305", "440303", "440306"][projectIndex],
        note: "虚构地址，仅用于功能测试",
      })),
      (await detail()).version,
    )
    if (definition.teams.length) {
      await projects.teams(
        actor,
        id,
        definition.teams.map((code, index) => ({
          teamId: orgs.get(code)!,
          reporterId: ids.get(definition.reporters[index]!)!,
        })),
        (await detail()).version,
      )
      await projects.members(
        actor,
        id,
        users
          .filter(
            (u) =>
              u.status === "ACTIVE" && definition.teams.some((code) => orgs.get(code) === u.orgId),
          )
          .map((u) => ({ userId: u.id, teamId: u.orgId!, startDate, endDate })),
        (await detail()).version,
      )
      await projects.state(actor, id, (await detail()).version, "activate")
    }
    for (let attachment = 1; attachment <= 2; attachment++) {
      await files.upload(
        actor,
        id,
        new File(
          [samplePdf(code, attachment)],
          attachment === 1 ? "测试合同正文.pdf" : "测试合同补充协议.pdf",
          { type: "application/pdf" },
        ),
      )
    }
    const indicatorNames = ["个别服务参与", "主题小组活动", "社区探访", "志愿者支持"]
    for (let index = 0; index < (definition.teams.length ? 4 : 2); index++) {
      const targetValue = index === 0 ? "10.00" : `${(index + 1) * 100}.00`
      const created = await projects.indicator(actor, id, {
        name: indicatorNames[index]!,
        unit: index === 1 ? "场" : "人次",
        definition: "每次完成服务后记录本次指标增量，经直接主管审批后累计",
        targetValue,
      })
      if (!definition.teams.length) continue
      const indicator = () => detail().then((p) => p.indicators.find((i) => i.id === created.id)!)
      await projects.allocations(
        actor,
        id,
        created.id,
        definition.teams.map((code) => ({
          teamId: orgs.get(code)!,
          targetValue: (Number(targetValue) / definition.teams.length).toFixed(2),
        })),
        (await indicator()).version,
      )
      await projects.indicatorState(actor, id, created.id, (await indicator()).version, "activate")
      for (let event = 0; event < 5; event++) {
        const teamIndex = event % definition.teams.length
        const username = definition.reporters[teamIndex]!
        const reporter = await identities.actor(ids.get(username)!)
        const date = new Date(`${today}T00:00:00Z`)
        date.setUTCDate(date.getUTCDate() - (projectIndex * 8 + index * 15 + event + 1))
        const record = await records.save(reporter, {
          indicatorId: created.id,
          teamId: orgs.get(definition.teams[teamIndex]!)!,
          serviceDate: date.toISOString().slice(0, 10),
          actualValue: ["10.00", "5.00", "3.00", "2.00", "1.00"][event]!,
          requestKey: `demo3-${id}-${created.id}-${event}`,
          note: `测试服务记录：${definition.name}，${indicatorNames[index]}，第${event + 1}次`,
        })
        if (event === 3) continue
        await records.state(reporter, record.id, 1, "submit")
        if (event === 2) continue
        await decide(record.id, username, event !== 4)
        if (event < 2) approved.push({ id: record.id, username })
      }
    }
  }
  const changeCases = [
    { index: 0, operation: "CORRECT", decision: true },
    { index: 1, operation: "CORRECT", decision: null },
    { index: 2, operation: "CORRECT", decision: false },
    { index: 3, operation: "DELETE", decision: true },
    { index: 3, operation: "RESTORE", decision: true },
    { index: 4, operation: "DELETE", decision: true },
    { index: 5, operation: "DELETE", decision: null },
    { index: 6, operation: "CORRECT", decision: null },
  ] as const
  for (const item of changeCases) {
    const original = approved[item.index]!
    const actor = await identities.actor(ids.get(original.username)!)
    const record = await records.detail(actor, original.id)
    await changes.create(actor, original.id, {
      version: record.version,
      operation: item.operation,
      actualValue: (Number(record.actualValue) + 1).toFixed(2),
      reason: `测试${item.operation}申请`,
      note: "虚构审批流程示例",
    })
    if (item.decision !== null) await decide(original.id, original.username, item.decision)
  }
}
