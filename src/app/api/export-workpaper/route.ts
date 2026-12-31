import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import {
  ClientProfileSchema,
  ForeignAccountSchema,
} from "@/lib/validation/schemas";
import { fetchTreasuryRatesForYear } from "@/lib/fx/treasury-client";
import { evaluateFbar } from "@/lib/tax-engine/fbar";
import { evaluateFatca } from "@/lib/tax-engine/fatca";

const ExportPayloadSchema = z.object({
  profile: ClientProfileSchema,
  accounts: z.array(ForeignAccountSchema),
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = ExportPayloadSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { profile, accounts } = parsed.data;
  const currencies = accounts.map((a) => a.currency);
  const rates = await fetchTreasuryRatesForYear(profile.taxYear, currencies);

  const fbar = evaluateFbar(profile.taxYear, accounts, rates);
  const fatca = evaluateFatca(profile, fbar);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Expat Tax Workpaper Platform";

  const summary = workbook.addWorksheet("Executive_Summary");
  summary.addRows([
    ["Client Code", profile.clientCode],
    ["Tax Year", profile.taxYear],
    ["Filing Status", profile.filingStatus],
    [
      "Aggregate Peak Balance (USD)",
      { formula: "SUM(Accounts_MultiYear!I2:I100)" },
    ],
    ["FBAR Required (FinCEN 114)", { formula: '=IF(B4>10000,"YES","NO")' }],
    ["FATCA Required (Form 8938)", fatca.form8938Required ? "YES" : "NO"],
    ["FATCA Threshold Rule", fatca.reason],
  ]);

  const accountsSheet = workbook.addWorksheet("Accounts_MultiYear");
  accountsSheet.addRow([
    "Bank",
    "Country",
    "Account (Masked)",
    "Type",
    "Ownership",
    "Currency",
    "Max Local",
    "Treasury Rate",
    "Max USD (Formula)",
  ]);

  fbar.accounts.forEach((acc, idx) => {
    const rowNum = idx + 2;
    accountsSheet.addRow([
      acc.bankName,
      acc.country,
      acc.accountNumberMasked,
      acc.accountType,
      acc.ownership,
      acc.currency,
      acc.maxBalanceLocal,
      acc.fxRateUsed,
      { formula: `G${rowNum}/H${rowNum}` },
    ]);
  });

  const fxSheet = workbook.addWorksheet("Treasury_FX_Rates");
  fxSheet.addRow(["Currency", "Rate per 1 USD", "Record Date", "Source"]);
  Object.values(rates).forEach((entry) => {
    fxSheet.addRow([
      entry.currency,
      entry.ratePerUsd,
      entry.recordDate,
      entry.source,
    ]);
  });

  const buffer = await workbook.xlsx.writeBuffer();

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="workpaper_${profile.clientCode}_${profile.taxYear}.xlsx"`,
    },
  });
}
