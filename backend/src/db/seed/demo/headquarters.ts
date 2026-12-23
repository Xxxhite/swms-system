import assert from "node:assert/strict"
import { db } from "../../index"
import * as s from "../../schema"
import { and, eq } from "drizzle-orm"
import type { Fixture, Row } from "./context"
import { keys } from "./context"
import { pdf } from "./pdf"

export async function seedHeadquarters({ call, people, day }: Fixture) {
  const manager = "project_manager",
    reviewer = "department",
    member = "supervisor"
  const m = people(manager),
    r = people(reviewer),
    worker = people(member)
  assert.equal(m.orgId, r.orgId)
  const partner = (await db.select().from(s.resources)).find((row) => row.name === "清禾公益基金会")
  assert.ok(partner)
  const read = async (id: number) => {
    const [p] = await db
      .select()
      .from(s.headquartersProjects)
      .where(eq(s.headquartersProjects.id, id))
    assert.ok(p)
    return p
  }
  const samples = []
  const cases = [
    ["馨守护·儿童友好社区共建", "ARCHIVED"],
    ["馨起点·新就业群体同行计划", "EXECUTING"],
    ["馨生活·居家长者安全守护", "TERMINATED"],
    ["馨+·公益伙伴协力计划", "PREPARING"],
    ["社区阅读与家庭陪伴基金", "PENDING"],
    ["馨生·社区文化伙伴行动", "DRAFT"],
    ["社区共治与志愿力量培育", "CLOSURE_PENDING"],
    ["家长支持与社区学习计划", "CHANGE_PENDING"],
    ["邻里合作与公益服务联合行动", "EXECUTING_EXCESS"],
  ] as const
  for (const [index, [name, state]] of cases.entries()) {
    const draft = {
      name,
      category: index % 2 ? "FUND" : "HEADQUARTERS",
      signingEntity: "温馨社工总部（虚构）",
      ...(index === 0 ? { partnerId: partner.id } : {}),
      partnerNameSnapshot: ["清禾公益基金会", "晴川社区发展中心", "青云社区服务中心"][index % 3],
      districtCode: ["440304", "440305", "440303"][index % 3],
      startDate: day(-90),
      endDate: day(90),
      purpose: "面向社区居民提供资源连接、能力培育与参与支持，形成可追溯的活动及服务记录",
      contractAmount: index < 2 ? "100000.00" : String(80000 + index * 10000),
    }
    const created = await call("/headquarters/projects", manager, "POST", draft)
    const id = created.id,
      path = "/headquarters/projects/" + id
    const current = () => read(id)
    const version = async () => (await current()).version
    await call(path + "/members", manager, "PUT", {
      version: await version(),
      managerId: m.id,
      signerId: m.id,
      members: [{ userId: worker.id, role: "MEMBER" }],
    })
    if (state !== "DRAFT") {
      await call(path + "/submit", manager, "POST", { version: await version(), approverId: r.id })
      if (state !== "PENDING") {
        const [task] = await db
          .select({ id: s.approvalTasks.id, version: s.approvalTasks.version })
          .from(s.approvalTasks)
          .innerJoin(s.approvalInstances, eq(s.approvalInstances.id, s.approvalTasks.instanceId))
          .where(
            and(
              eq(s.approvalInstances.businessId, id),
              eq(s.approvalInstances.businessType, "HEADQUARTERS_INITIATION"),
            ),
          )
        assert.ok(task)
        await call("/headquarters/approvals/" + task.id + "/approve", reviewer, "POST", {
          version: task.version,
          comment: "项目目标和分工已核对",
        })
      }
    }
    if (!["DRAFT", "PENDING", "PREPARING"].includes(state)) {
      await call(path + "/plan", manager, "PUT", {
        version: await version(),
        summary: "建立协作网络、完成服务开展和实际成效核对",
        milestones: [
          { title: "组织协调及社区需求核实", dueDate: day(-30) },
          { title: "服务资料与成果核验", dueDate: day(30) },
        ],
      })
      await call(path + "/plan/confirm", manager, "POST", { version: await version() })
      await call(path + "/metrics", manager, "PUT", {
        version: await version(),
        id: null,
        name: "社区服务活动",
        definition: "每次独立活动计一次，不重复累计更正版本",
        unit: "场",
        standardId: null,
      })
      const metrics = await call<{ rows: Row[] }>(path + "/metrics", manager)
      const metric = metrics.rows[0]!
      await call(path + "/metrics/" + metric.id + "/target", manager, "PUT", {
        version: await version(),
        kind: "QUANTITATIVE",
        quantity: "20",
      })
      await call(path + "/metrics", manager, "PUT", {
        version: await version(),
        id: null,
        name: "服务模式与经验总结",
        definition: "由实际服务过程形成工作方法记录，独立确认事实",
        unit: "项",
        standardId: null,
      })
      const second = (await call<{ rows: Row[] }>(path + "/metrics", manager)).rows[1]!
      await call(path + "/metrics/" + second.id + "/target", manager, "PUT", {
        version: await version(),
        kind: "QUALITATIVE",
        criterion: "完成一次服务模式复盘和经验整理",
      })
      await call(path + "/start", manager, "POST", { version: await version() })

      const payload = {
        metricId: metric.id,
        serviceDate: day(-12),
        sourceDescription: "社区工作坊与合作方活动签收记录",
        quantity: "4",
        sourceKey: "activity-report-01",
        requestKey: keys(),
      }
      const outcome = await call(path + "/outcomes", manager, "POST", payload)
      const outVer = async (oid: number) => {
        const [record] = await db
          .select()
          .from(s.headquartersOutcomes)
          .where(eq(s.headquartersOutcomes.id, oid))
        assert.ok(record)
        return record.version
      }
      const submit = async (oid: number, decision: "CONFIRMED" | "RETURNED" | null) => {
        await call(path + "/outcomes/" + oid + "/submit", manager, "POST", {
          version: await outVer(oid),
          reviewerId: r.id,
        })
        if (decision) {
          const [review] = await db
            .select()
            .from(s.headquartersOutcomeReviews)
            .where(
              and(
                eq(s.headquartersOutcomeReviews.outcomeId, oid),
                eq(s.headquartersOutcomeReviews.status, "PENDING"),
              ),
            )
          assert.ok(review)
          await call("/headquarters/outcome-reviews/" + review.id + "/decision", reviewer, "POST", {
            decision,
            reason: decision === "RETURNED" ? "请补充一次活动的有效记录" : "服务依据与活动次数一致",
          })
        }
      }
      await submit(outcome.id, "RETURNED")
      await call(path + "/outcomes/" + outcome.id, manager, "PATCH", {
        version: await outVer(outcome.id),
        serviceDate: day(-12),
        sourceDescription: payload.sourceDescription,
        quantity: "5",
      })
      await submit(outcome.id, "CONFIRMED")
      const correction = await call(
        path + "/outcomes/" + outcome.id + "/correction",
        manager,
        "POST",
        { version: await outVer(outcome.id), reason: "核实遗漏的一场活动" },
      )
      await call(path + "/outcomes/" + correction.id, manager, "PATCH", {
        version: await outVer(correction.id),
        serviceDate: day(-12),
        sourceDescription: payload.sourceDescription,
        quantity: "6",
      })
      await submit(correction.id, "CONFIRMED")
      if (state === "EXECUTING") {
        const qualitative = await call(path + "/outcomes", member, "POST", {
          metricId: second.id,
          serviceDate: day(-7),
          sourceDescription: "团队服务复盘纪要",
          description: "总结了社区资源协调和居民参与组织方法，形成下一阶段可复用工作建议",
          sourceKey: "qualitative-summary-01",
          requestKey: keys(),
        })
        await call(path + "/outcomes/" + qualitative.id + "/submit", member, "POST", {
          version: await outVer(qualitative.id),
          reviewerId: m.id,
        })
        const [review] = await db
          .select()
          .from(s.headquartersOutcomeReviews)
          .where(
            and(
              eq(s.headquartersOutcomeReviews.outcomeId, qualitative.id),
              eq(s.headquartersOutcomeReviews.status, "PENDING"),
            ),
          )
        assert.ok(review)
        await call("/headquarters/outcome-reviews/" + review.id + "/decision", manager, "POST", {
          decision: "CONFIRMED",
          reason: "项目经理核对成员总结与实际工作事实",
        })
      }
      const change = await call(path + "/changes", manager, "POST", {
        version: await version(),
        reviewerId: r.id,
        reason: "与协作单位重新核对执行期活动目标",
        kind: "TARGET",
        metricId: metric.id,
        quantity: "10",
      })
      if (state !== "CHANGE_PENDING")
        await call("/headquarters/change-reviews/" + change.id + "/decision", reviewer, "POST", {
          decision: "APPROVED",
          reason: "基线调整留痕",
        })
      if (state === "CHANGE_PENDING") {
        samples.push({ id, name, status: (await current()).status, case: state })
        continue
      }
      const material = await call(path + "/materials", manager, "POST", {
        name: "服务过程证据及合作总结",
        required: true,
        responsibleId: worker.id,
      })
      const upload = async (label: string) => {
        const f = new FormData()
        f.set("file", pdf(label))
        return call<{ revision: number }>(
          path + "/materials/" + material.id + "/file",
          member,
          "POST",
          f,
        )
      }
      const first = await upload("service-recap-draft")
      await call(path + "/materials/" + material.id + "/check", reviewer, "POST", {
        revision: first.revision,
        decision: "RETURNED",
        reason: "请补录合作单位核实事项",
      })
      const revision = await upload("service-recap-confirmed")
      await call(path + "/materials/" + material.id + "/check", reviewer, "POST", {
        revision: revision.revision,
        decision: "ACCEPTED",
        reason: "证据完整",
      })
      await call(path + "/evaluations", manager, "POST", {
        phase: "MIDTERM",
        subject: "项目阶段回顾",
        assessmentDate: day(-8),
        conclusion: "协作模式逐步稳定，继续关注活动目标完成情况",
      })
      if (state === "EXECUTING") {
        const followup = await call("/analysis/headquarters/followups", "admin", "POST", {
          projectId: id,
          sourceKind: "OUTCOME",
          sourceId: metric.id,
          ownerId: m.id,
          title: "核对社区活动成果偏差",
          notes: "有效成果6场，相对调整后10场目标存在偏差",
          dueDate: day(7),
          requestKey: keys(),
        })
        await call(
          "/analysis/headquarters/followups/" + followup.id + "/complete",
          manager,
          "POST",
          {
            version: 1,
            result: "已经与合作方确认剩余活动的组织安排，并跟进目标进展",
          },
        )
        await call(path + "/materials", manager, "POST", {
          name: "后续汇报及结项清单",
          required: false,
          responsibleId: worker.id,
        })
        const pending = await call(path + "/outcomes", manager, "POST", {
          ...payload,
          sourceKey: "activity-report-02",
          requestKey: keys(),
          quantity: "1",
        })
        await submit(pending.id, null)
      }

      const amount = draft.contractAmount
      await call(path + "/installments", manager, "PUT", {
        version: await version(),
        rows:
          state === "TERMINATED"
            ? [
                { id: null, name: "首期预付款", amount: "40000", dueDate: day(-10), isTail: false },
                {
                  id: null,
                  name: "后期结项款",
                  amount: String(Number(amount) - 40000),
                  dueDate: day(45),
                  isTail: true,
                },
              ]
            : [{ id: null, name: "项目应收", amount, dueDate: day(-10), isTail: true }],
      })
      const [installment] = await db
        .select()
        .from(s.headquartersInstallments)
        .where(eq(s.headquartersInstallments.projectId, id))
      assert.ok(installment)
      const receipt = async (value: string) =>
        call(path + "/receipts", manager, "POST", {
          installmentId: installment.id,
          amount: value,
          receivedDate: day(-2),
          requestKey: keys(),
        })
      if (state === "ARCHIVED") {
        const received = await receipt("58000")
        const corrected = await call(path + "/receipts/correction", manager, "POST", {
          installmentId: installment.id,
          originalId: received.id,
          reviewerId: r.id,
          amount: "50000",
          receivedDate: day(-2),
          reason: "核对银行到账单的实际金额",
          requestKey: keys(),
        })
        await call("/headquarters/projects/receipt-reviews/decision", reviewer, "POST", {
          receiptId: corrected.id,
          decision: "APPROVE",
          comment: "原记录不再生效",
        })
        const closure = await call(path + "/closure", manager, "POST", {
          version: await version(),
          reviewerId: r.id,
          report: "说明已完成服务及结项责任",
          actualDate: day(0),
          actualAmount: "90000",
          allocation: [{ id: installment.id, amount: "90000" }],
          differenceReason: "实际确认合同范围调减",
          shortfallReason: "配合合作方调整实际活动次数",
        })
        await call(
          "/headquarters/disposition-reviews/" + closure.id + "/decision",
          reviewer,
          "POST",
          { kind: "CLOSURE", decision: "APPROVED", reason: "核对有效成果、材料和应收调整" },
        )
        await receipt("40000")
      } else if (state === "EXECUTING") {
        await receipt("40000.01")
        await receipt("59999.99")
      } else if (state === "EXECUTING_EXCESS") {
        await receipt("160000.01")
      } else if (state === "TERMINATED") {
        const termination = await call(path + "/termination", manager, "POST", {
          version: await version(),
          reviewerId: r.id,
          reason: "虚构合作方终止后续执行，保留原服务证据",
        })
        await call(
          "/headquarters/disposition-reviews/" + termination.id + "/decision",
          reviewer,
          "POST",
          { kind: "TERMINATION", decision: "APPROVED", reason: "同意终止，保留应收与历史" },
        )
      } else if (state === "CLOSURE_PENDING") {
        await receipt("15000")
        await call("/analysis/headquarters/followups", "admin", "POST", {
          projectId: id,
          sourceKind: "RECEIVABLE",
          sourceId: installment.id,
          ownerId: m.id,
          title: "联系合作方核实逾期回款",
          notes: "合约应收尚有余额，请及时核对实际回款安排",
          dueDate: day(5),
          requestKey: keys(),
        })
        await call(path + "/closure", manager, "POST", {
          version: await version(),
          reviewerId: r.id,
          report: "本期成果已核对，待独立验收",
          actualDate: day(0),
          actualAmount: amount,
          shortfallReason: "依现场情况调整活动数量",
        })
      }
    }
    samples.push({ id, name, status: (await current()).status, case: state })
  }
  return samples
}
