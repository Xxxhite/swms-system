import ExcelJS from "exceljs"
import { excelDecimal, excelDecimalFormat, excelDecimalNote } from "@/modules/analysis/excel-number"
import { db } from "@/db/index"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { distributionDetails, distributionDetailsQuery } from "./headquarters-analysis.service"
import { headquartersProgress, headquartersProgressQuery } from "./headquarters-analysis-progress"
import { headquartersRisk, headquartersRiskQuery } from "./headquarters-analysis-risk"
import { utc8BusinessDate } from "../finance/headquarters-receivable-aging"

type Cell = string | number | null | undefined
type Query = typeof distributionDetailsQuery.static &
  typeof headquartersProgressQuery.static &
  typeof headquartersRiskQuery.static
export type HeadquartersExportKind = "distribution" | "outcomes" | "risk"
export async function exportHeadquarters(actor: Actor, kind: HeadquartersExportKind, query: Query) {
  requirePermission(actor, "analysis:report:export")
  const book = new ExcelJS.Workbook()
  const notes = book.addWorksheet("口径")
  notes.addRow([
    "总部项目分析",
    kind === "distribution" ? "分布与签约" : kind === "outcomes" ? "成果偏差" : "回款风险",
  ])
  notes.addRow(["统计业务日（UTC+8）", utc8BusinessDate()])
  notes.addRow(["授权", "与当前报表使用相同项目范围及金额权限"])
  notes.addRow([
    "口径",
    "合同额按独立项目计；实际签约、服务、到账日期分开；定性不算百分比；未知不等于零。",
  ])
  notes.addRow([excelDecimalNote])
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && key !== "page") notes.addRow([key, String(value)])
  const sheet = (name: string, head: string[], rows: Cell[][], decimalColumns: number[] = []) => {
    if (rows.length > 5000) throw AppError.badRequest("明细超过 5000 条，请缩小筛选再导出")
    const s = book.addWorksheet(name)
    s.addRow(head)
    s.getRow(1).font = { bold: true }
    s.views = [{ state: "frozen", ySplit: 1 }]
    for (const row of rows)
      s.addRow(row.map((x, i) => (decimalColumns.includes(i + 1) ? excelDecimal(x) : x) ?? ""))
    for (const column of decimalColumns) s.getColumn(column).numFmt = excelDecimalFormat
    s.columns.forEach((c) => (c.width = 22))
  }
  await db.transaction(
    async (tx) => {
      if (kind === "distribution") {
        const data = await distributionDetails(tx, actor, query, true)
        notes.addRow(["项目数", data.total.count])
        if (data.maySeeAmount) {
          const amountRow = notes.addRow(["合同金额", excelDecimal(data.total.amount) ?? "待补录"])
          amountRow.getCell(2).numFmt = excelDecimalFormat
        }
        sheet(
          "项目及签约",
          [
            "编号",
            "项目",
            "来源编号",
            "地区",
            "领域",
            "对象",
            "品牌",
            "签单人",
            "实际签约日期",
            ...(data.maySeeAmount ? ["原合同金额"] : []),
          ],
          data.rows.map((r) => [
            r.code,
            r.name,
            r.sourceId,
            r.districtName ?? r.districtCode,
            r.serviceFieldCode,
            r.objectCodes.join("、"),
            r.brandCodes.join("、"),
            r.signerName ?? r.signerId,
            r.signedOn,
            ...(data.maySeeAmount ? [r.amount] : []),
          ]),
          data.maySeeAmount ? [10] : [],
        )
      } else if (kind === "outcomes") {
        const data = await headquartersProgress(tx, actor, query)
        sheet(
          "定量",
          ["项目", "原指标", "原ID", "单位", "当前目标", "有效完成", "尚差", "完成率(%)", "确认数"],
          data.quantitative.map((r) => [
            r.projectName,
            r.name,
            r.id,
            r.unit,
            r.target,
            r.completed,
            r.shortfall,
            r.rate,
            r.facts,
          ]),
          [5, 6, 7, 8],
        )
        sheet(
          "定性",
          ["项目", "原指标", "原ID", "标准", "确认数"],
          data.qualitative.map((r) => [r.projectName, r.name, r.id, r.criterion, r.facts]),
        )
        sheet(
          "未配置",
          ["项目", "原指标", "原ID"],
          data.unconfigured.map((r) => [r.projectName, r.name, r.id]),
        )
      } else {
        const data = await headquartersRisk(tx, actor, query)
        sheet(
          "回款项目",
          [
            "编号",
            "项目",
            "原合同额",
            "结项额",
            "有效应收",
            "有效实收",
            "区间实收",
            "差额",
            "逾期余额",
            "回款比例(%)",
            "差异说明",
          ],
          data.rows.map((r) => [
            r.code,
            r.name,
            r.contract,
            r.settlement,
            r.receivable,
            r.paid,
            r.receivedInPeriod,
            r.balance,
            r.overdue,
            r.rate,
            r.differenceReason,
          ]),
          [3, 4, 5, 6, 7, 8, 9, 10],
        )
        sheet(
          "分期账龄",
          [
            "编号",
            "项目",
            "期次",
            "约定日",
            "金额",
            "实收",
            "待收差额",
            "逾期余额",
            "逾期天数",
            "结清延迟天数",
          ],
          data.rows.flatMap((r) =>
            r.installments.map((i) => [
              r.code,
              r.name,
              i.name,
              i.dueDate,
              i.amount,
              i.paid,
              i.balance,
              i.overdueBalance,
              i.overdueDays,
              i.settledDeltaDays,
            ]),
          ),
          [5, 6, 7, 8],
        )
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  )
  return new Uint8Array(await book.xlsx.writeBuffer())
}
