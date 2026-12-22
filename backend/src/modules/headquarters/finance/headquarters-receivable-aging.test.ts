import { describe, expect, test } from "bun:test"
import {
  ageBand,
  installmentAging,
  receivableRatio,
  utc8BusinessDate,
} from "./headquarters-receivable-aging"

describe("总部账龄以 UTC+8 日期和实际有效余额计算", () => {
  test("午夜与账龄边界", () => {
    expect(utc8BusinessDate(Date.parse("2026-12-16T15:59:59.999Z"))).toBe("2026-12-16")
    expect(utc8BusinessDate(Date.parse("2026-12-16T16:00:00.000Z"))).toBe("2026-12-17")
    expect([0, 1, 90, 91, 180, 181, 365, 366, 730, 731].map(ageBand)).toEqual([
      null,
      "1–90",
      "1–90",
      "91–180",
      "91–180",
      "181–365",
      "181–365",
      "366–730",
      "366–730",
      "731+",
    ])
  })
  test("条件期不计逾期，约定日当天也不算逾期", () => {
    expect(
      installmentAging("20.00", null, { paid: 500n, lastDate: "2026-05-01" }, "2026-05-30"),
    ).toMatchObject({ balance: "15.00", overdueDays: null, overdueBalance: "0.00" })
    expect(installmentAging("20.00", "2026-05-30", undefined, "2026-05-30")).toMatchObject({
      overdueDays: 0,
      overdueBalance: "0.00",
    })
  })
  test("部分到账保留余额，结清保留延迟，超收不冲销", () => {
    expect(
      installmentAging("20.00", "2026-05-01", { paid: 500n, lastDate: "2026-05-02" }, "2026-05-11"),
    ).toMatchObject({ overdueDays: 10, overdueBalance: "15.00", settledDeltaDays: null })
    expect(
      installmentAging(
        "20.00",
        "2026-05-01",
        { paid: 2000n, lastDate: "2026-05-11" },
        "2026-06-01",
      ),
    ).toMatchObject({
      overdueDays: null,
      balance: "0.00",
      settledDeltaDays: 10,
      overdueBalance: "0.00",
    })
    expect(
      installmentAging(
        "20.00",
        "2026-05-01",
        { paid: 2001n, lastDate: "2026-04-25" },
        "2026-06-01",
      ),
    ).toMatchObject({ balance: "-0.01", settledDeltaDays: -6, overpaid: true })
    expect(receivableRatio(2000n, 0n)).toBeNull()
    expect(receivableRatio(1n, 3n)).toBe("33.33")
  })
})
