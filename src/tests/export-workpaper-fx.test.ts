import { describe, expect, it, vi, beforeEach } from "vitest";
import ExcelJS from "exceljs";

vi.mock("@/lib/fx/treasury-client", () => ({
  fetchTreasuryRatesForYear: vi.fn(async () => ({
    RSD: {
      currency: "RSD",
      ratePerUsd: 128.921,
      recordDate: "2025-12-31",
      source: "LIVE_TREASURY_API",
    },
    EUR: {
      currency: "EUR",
      ratePerUsd: 0.851,
      recordDate: "2025-12-31",
      source: "LIVE_TREASURY_API",
    },
  })),
}));

import { POST } from "@/app/api/export-workpaper/route";

describe("export-workpaper FX division regression", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("divides local balances by ratePerUsd in summary totals and Excel formulas", async () => {
    const payload = {
      profile: {
        clientCode: "EXP-2025-001",
        taxYear: 2025,
        filingStatus: "SINGLE",
        residesAbroad: true,
        meetsAbroadTest: true,
        nonWillfulDeclaration: true,
        threeYear1040Filed: false,
        sixYearFbarFiled: false,
      },
      accounts: [
        {
          id: "rsd-1",
          taxYear: 2025,
          bankName: "Raiffeisen Bank",
          country: "Serbia",
          accountNumberMasked: "****5678",
          accountType: "CHECKING",
          ownership: "SOLE",
          currency: "RSD",
          maxBalanceLocal: 1_450_000,
          yearEndBalanceLocal: 1_100_000,
        },
        {
          id: "eur-1",
          taxYear: 2025,
          bankName: "N26 Bank",
          country: "Germany",
          accountNumberMasked: "****3000",
          accountType: "CHECKING",
          ownership: "SOLE",
          currency: "EUR",
          maxBalanceLocal: 10_000,
          yearEndBalanceLocal: 8_500,
        },
      ],
    };

    const req = new Request("http://localhost/api/export-workpaper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const arrayBuffer = await res.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);

    const accSheet = wb.getWorksheet("Accounts_MultiYear");
    expect(accSheet).toBeDefined();

    const rsdFormula = accSheet!.getCell("G2").value as { formula?: string };
    const eurFormula = accSheet!.getCell("G3").value as { formula?: string };

    expect(rsdFormula?.formula).toContain("/F2");
    expect(rsdFormula?.formula).not.toContain("*F2");
    expect(eurFormula?.formula).toContain("/F3");
    expect(eurFormula?.formula).not.toContain("*F3");

    const summarySheet = wb.getWorksheet("Executive_Summary");
    expect(summarySheet).toBeDefined();

    let peakResult: number | undefined;
    summarySheet!.eachRow((row) => {
      if (row.getCell(1).value === "Aggregate Peak Balance (USD)") {
        const val = row.getCell(2).value as { result?: number };
        peakResult = val?.result;
      }
    });

    const expectedPeak =
      Number((1_450_000 / 128.921).toFixed(2)) +
      Number((10_000 / 0.851).toFixed(2));

    expect(peakResult).toBeDefined();
    expect(Math.abs((peakResult ?? 0) - expectedPeak)).toBeLessThan(0.05);
    expect(peakResult ?? 0).toBeLessThan(50_000);
  });
});
