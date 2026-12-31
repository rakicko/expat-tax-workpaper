import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import {
  ClientProfileSchema,
  ForeignAccountSchema,
  type ClientProfile,
  type ForeignAccount,
} from "@/lib/validation/schemas";
import { evaluateFbar } from "@/lib/tax-engine/fbar";
import { evaluateFatca } from "@/lib/tax-engine/fatca";
import { evaluateStreamlined } from "@/lib/tax-engine/streamlined";
import { fetchTreasuryRatesForYear } from "@/lib/fx/treasury-client";
import { resolveRateToUsd } from "@/lib/fx/rate-lookup";
import { auditFxRatesForExport } from "@/lib/fx/rate-audit";

const ExportRequestSchema = z.object({
  profile: ClientProfileSchema,
  accounts: z.array(ForeignAccountSchema).max(250),
});

interface FxRateEntry {
  currency: string;
  ratePerUsd: number;
  recordDate: string;
  source: string;
}

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF0F172A" },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF1F5F9" },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  row.fill = HEADER_FILL;
  row.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  row.height = 24;
  row.eachCell((cell) => {
    cell.border = THIN_BORDER;
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ExportRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { profile, accounts } = parsed.data;
    const currencies = Array.from(new Set(accounts.map((a) => a.currency)));

    const fxSnapshot = await (
      fetchTreasuryRatesForYear as (
        taxYear: number,
        currencies: string[],
        accounts?: ForeignAccount[]
      ) => Promise<Record<string, unknown>>
    )(profile.taxYear, currencies, accounts);

    const rawRates: unknown = fxSnapshot;

    const numericRates: Record<string, number> = {};
    const entryRates: Record<string, FxRateEntry> = {};
    const rateSources = new Set<string>();

    const auditItems: Array<{ currency: string; rate: number; source: string; asOf: string }> = [];
    for (const ccy of currencies) {
      const resolved = resolveRateToUsd(rawRates, ccy);
      numericRates[ccy] = resolved.rate;
      rateSources.add(resolved.source);
      entryRates[ccy] = {
        currency: ccy,
        ratePerUsd: resolved.rate,
        recordDate: resolved.asOf || `${profile.taxYear}-12-31`,
        source: resolved.source,
      };
      auditItems.push({
        currency: ccy,
        rate: resolved.rate,
        source: resolved.source,
        asOf: resolved.asOf,
      });
    }

    const fxAudit = auditFxRatesForExport(auditItems);
    const confirmedFallback = req.headers.get("x-confirm-fx-fallback") === "true";
    if (fxAudit.status === "blocking" && !confirmedFallback) {
      return NextResponse.json(
        {
          error: "FX_FALLBACK_CONFIRMATION_REQUIRED",
          audit: fxAudit,
        },
        { status: 409 }
      );
    }

    const fbarRaw = evaluateFbar(profile.taxYear, accounts, entryRates as never) as
      | { fbarRequired?: boolean }
      | undefined;
    const fbarRequired = Boolean(fbarRaw?.fbarRequired);

    const fatcaRaw = (evaluateFatca as (...args: unknown[]) => unknown)(
      profile,
      fbarRaw,
      profile.taxYear
    ) as { form8938Required?: boolean; reason?: string } | undefined;
    const fatcaRequired = Boolean(fatcaRaw?.form8938Required);
    const complianceNotes =
      fatcaRaw?.reason ?? "Evaluated against Form 8938 expat thresholds.";

    const ratesByYear: Record<number, Record<string, FxRateEntry>> = {
      [profile.taxYear]: entryRates,
    };

    const streamlinedRaw = (
      evaluateStreamlined as (
        profile: ClientProfile,
        taxYear: number,
        accounts?: ForeignAccount[],
        ratesByYear?: Record<number, Record<string, FxRateEntry>>
      ) => { eligibleForSfop?: boolean } | undefined
    )(profile, profile.taxYear, accounts, ratesByYear);
    const sfopEligible = Boolean(streamlinedRaw?.eligibleForSfop);

    const ratesSummarySource = Array.from(rateSources).join(", ") || "TREASURY";

    const wb = new ExcelJS.Workbook();
    wb.creator = "1040 Abroad — Expat Tax Compliance Workpaper";
    wb.created = new Date();

    const summary = wb.addWorksheet("Executive_Summary", {
      views: [{ state: "frozen", ySplit: 2 }],
    });

    summary.mergeCells("A1:C1");
    summary.getCell("A1").value = `EXPAT TAX COMPLIANCE WORKPAPER — ${profile.taxYear}`;
    summary.getCell("A1").font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
    summary.getCell("A1").fill = HEADER_FILL;
    summary.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    summary.getRow(1).height = 30;

    const lastAccountRow = Math.max(2, accounts.length + 1);
    const peakUsdTotal = Number(
      accounts
        .reduce((accSum, a) => accSum + a.maxBalanceLocal * (numericRates[a.currency] ?? 1), 0)
        .toFixed(2)
    );
    const yearEndUsdTotal = Number(
      accounts
        .reduce((accSum, a) => accSum + a.yearEndBalanceLocal * (numericRates[a.currency] ?? 1), 0)
        .toFixed(2)
    );

    const summaryRows: Array<[string, string | number | { formula: string; result?: number }, string?]> = [
      ["Client Code (Zero-PII)", profile.clientCode],
      ["Tax Year", profile.taxYear, "0"],
      ["Filing Status", profile.filingStatus],
      [
        "Resides Abroad / Meets Abroad Test",
        `${profile.residesAbroad} / ${profile.meetsAbroadTest}`,
      ],
      ["FX Rate Source", ratesSummarySource],
      ["FX Audit Status", fxAudit.status.toUpperCase()],
      ["FX Audit Note", fxAudit.summaryMessage],
      [
        "Aggregate Peak Balance (USD)",
        { formula: `SUM(Accounts_MultiYear!G2:G${lastAccountRow})`, result: peakUsdTotal },
        "$#,##0.00",
      ],
      [
        "Aggregate Year-End Balance (USD)",
        { formula: `SUM(Accounts_MultiYear!H2:H${lastAccountRow})`, result: yearEndUsdTotal },
        "$#,##0.00",
      ],
      ["FBAR Required (FinCEN 114)", fbarRequired ? "YES" : "NO"],
      ["FATCA Required (Form 8938)", fatcaRequired ? "YES" : "NO"],
      ["SFOP Eligible", sfopEligible ? "YES" : "NO"],
      ["Compliance Notes", complianceNotes],
    ];

    for (const [label, val, numFmt] of summaryRows) {
      const r = summary.addRow([label, val]);
      const c1 = r.getCell(1);
      const c2 = r.getCell(2);
      c1.font = { bold: true, color: { argb: "FF0F172A" } };
      c1.fill = SUBHEADER_FILL;
      c1.border = THIN_BORDER;
      c2.border = THIN_BORDER;
      c2.alignment = {
        vertical: "top",
        wrapText: true,
        horizontal:
          typeof val === "number" || typeof val === "object" ? "right" : "left",
      };
      if (numFmt) c2.numFmt = numFmt;
      r.height = label === "Compliance Notes" ? 42 : 20;
    }

    summary.getColumn(1).width = 38;
    summary.getColumn(2).width = 44;
    summary.getColumn(3).width = 16;

    const accSheet = wb.addWorksheet("Accounts_MultiYear", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const accHeader = accSheet.addRow([
      "Tax Year",
      "Bank",
      "Country",
      "Account (Masked)",
      "Currency",
      "FX Rate (to USD)",
      "Max Balance (USD)",
      "Year-End Balance (USD)",
      "FBAR Flag",
    ]);
    styleHeaderRow(accHeader);
    accSheet.autoFilter = "A1:I1";

    for (const acc of accounts) {
      const rate = numericRates[acc.currency] ?? 1;
      const rowIndex = accSheet.rowCount + 1;
      const r = accSheet.addRow([
        acc.taxYear,
        acc.bankName,
        acc.country,
        acc.accountNumberMasked,
        acc.currency,
        rate,
        { formula: `ROUND(${acc.maxBalanceLocal}*F${rowIndex},2)` },
        { formula: `ROUND(${acc.yearEndBalanceLocal}*F${rowIndex},2)` },
        { formula: `IF(G${rowIndex}>=10000,"CHECK","OK")` },
      ]);
      r.eachCell((cell, col) => {
        cell.border = THIN_BORDER;
        if (col === 6) cell.numFmt = "0.000000";
        if (col === 7 || col === 8) cell.numFmt = "$#,##0.00";
      });
    }

    [12, 24, 18, 20, 12, 16, 20, 22, 14].forEach((w, i) => {
      accSheet.getColumn(i + 1).width = w;
    });

    const fxSheet = wb.addWorksheet("Treasury_FX_Rates", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const fxHeader = fxSheet.addRow(["Currency", "USD Multiplier", "Source", "As Of"]);
    styleHeaderRow(fxHeader);
    fxSheet.autoFilter = "A1:D1";

    for (const ccy of currencies) {
      const resolved = resolveRateToUsd(rawRates, ccy);
      const auditedItem = fxAudit.items.find((item) => item.currency === ccy);
      const r = fxSheet.addRow([ccy, resolved.rate, resolved.source, resolved.asOf]);
      const isFallbackRow = auditedItem && auditedItem.trust !== "verified";
      r.eachCell((cell, col) => {
        cell.border = THIN_BORDER;
        if (isFallbackRow) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFFFFBEB" },
          };
        }
        if (col === 2) cell.numFmt = "0.000000";
      });
    }

    [14, 18, 24, 22].forEach((w, i) => {
      fxSheet.getColumn(i + 1).width = w;
    });

    const buffer = await wb.xlsx.writeBuffer();
    const filename = `workpaper_${profile.clientCode}_${profile.taxYear}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Export workpaper error:", err);
    return NextResponse.json(
      { error: "Failed to generate Excel workpaper" },
      { status: 500 }
    );
  }
}
