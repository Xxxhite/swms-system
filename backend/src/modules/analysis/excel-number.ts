/** Excel 最多可靠保存 15 位有效数字。只转换预知的两位小数业务列，超精度原样保留文本。 */
export function excelDecimal<T extends string | number | null | undefined>(value: T): T | number {
  if (typeof value !== "string" || !/^-?(0|[1-9][0-9]{0,12})(\.[0-9]{1,2})?$/.test(value))
    return value
  const [whole, fraction = ""] = value.split(".")
  const normalized = `${whole}.${fraction.padEnd(2, "0")}`
  const amount = Number(value)
  return Number.isFinite(amount) && amount.toFixed(2) === normalized ? amount : value
}

export const excelDecimalFormat = "0.00"
export const excelDecimalNote =
  "数值列采用两位小数；超出 Excel 安全精度的数值保留原文本，百分率以百分数表示。"
