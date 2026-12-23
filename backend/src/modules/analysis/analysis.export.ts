import ExcelJS from "exceljs"
import { excelDecimal, excelDecimalFormat, excelDecimalNote } from "./excel-number"
import type { ServiceRecordService } from "@/modules/service-record/service-record.service"
type Rows = Awaited<ReturnType<ServiceRecordService["progress"]>>
/** 输出真实 xlsx；文本明确写字符串，用户输入不会作为 Excel 公式执行。 */
export async function exportIndicators(rows: Rows): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook()
  book.creator = "温馨社工"
  book.created = new Date()
  const warnings = { green: "已达标", yellow: "黄色预警", orange: "橙色预警", red: "红色预警" }
  for (const [scope, name] of [
    ["PROJECT", "合同指标"],
    ["TEAM", "团队指标"],
    ["SELF", "本人记录"],
  ]) {
    const sheet = book.addWorksheet(name!)
    sheet.addRow([
      "项目",
      "指标",
      "单位",
      "统计口径",
      "统计范围",
      "目标",
      "当月新增",
      "累计完成",
      "完成率(%)",
      "到期日",
      "预警",
      "已逾期",
      "业务日期",
      "累计口径",
      "服务区域",
    ])
    for (const r of rows.filter((r) => r.statisticsScope === scope))
      sheet.addRow([
        r.projectName,
        r.indicatorName,
        r.unit,
        r.definition,
        r.teamName,
        excelDecimal(r.targetValue),
        excelDecimal(r.monthlyValue),
        excelDecimal(r.cumulative),
        excelDecimal(r.completionRate),
        r.endDate,
        r.warningLevel ? warnings[r.warningLevel] : "本人局部数据",
        r.overdue ? "是" : "否",
        r.asOfDate,
        r.calculationNote,
        r.serviceArea,
      ])
    sheet.getRow(1).font = { bold: true }
    sheet.views = [{ state: "frozen", ySplit: 1 }]
    sheet.columns.forEach((c) => (c.width = 20))
    sheet.getColumn(4).width = 40
    for (const column of [6, 7, 8, 9]) sheet.getColumn(column).numFmt = excelDecimalFormat
    sheet.autoFilter = { from: "A1", to: "O1" }
  }
  const note = book.addWorksheet("口径说明")
  note.addRow(["合同、团队与本人记录分别展示，不将分层记录重复相加。"])
  note.addRow(["按现有有效记录回算，草稿及撤销记录不计累计；不同单位及口径不得混合。"])
  note.addRow([excelDecimalNote, "本人局部记录不计算团队完成率。"])
  note.addRow([
    "人数按对象编号去重；工作人员小时按人员实际时段取并集。月度与团队结果不能直接相加为合同累计。",
  ])
  return new Uint8Array(await book.xlsx.writeBuffer())
}
