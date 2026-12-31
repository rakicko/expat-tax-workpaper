import { FxRateEntry } from "@/lib/fx/fallback-rates";
import { ClientProfile, ForeignAccount } from "@/lib/validation/schemas";
import { evaluateFbar } from "./fbar";
import { evaluateFatca } from "./fatca";

export interface StreamlinedYearRow {
  taxYear: number;
  form1040InScope: boolean;
  fbarInScope: boolean;
  aggregatePeakBalanceUsd: number;
  aggregateYearEndBalanceUsd: number;
  fbarRequired: boolean;
  form8938Required: boolean;
  status: "ACTION_REQUIRED" | "FBAR_ONLY" | "READY_NO_FILING" | "OUT_OF_WINDOW";
}

export interface StreamlinedAssessment {
  eligibleForSfop: boolean;
  missing1040Years: number;
  missingFbarYears: number;
  blockers: string[];
  schedule: StreamlinedYearRow[];
}

export function evaluateStreamlined(
  profile: ClientProfile,
  taxYear: number,
  accounts: ForeignAccount[] = [],
  ratesByYear: Record<number, Record<string, FxRateEntry>> = {}
): StreamlinedAssessment {
  const blockers: string[] = [];

  if (!profile.nonWillfulDeclaration) {
    blockers.push("Missing non-willful conduct certification (Form 14653).");
  }
  if (!profile.meetsAbroadTest) {
    blockers.push(
      "Does not document 330 full days abroad or Bona Fide Residence test."
    );
  }

  const missing1040Years = profile.threeYear1040Filed ? 0 : 3;
  const missingFbarYears = profile.sixYearFbarFiled ? 0 : 6;

  const schedule: StreamlinedYearRow[] = [];
  for (let offset = 0; offset < 6; offset++) {
    const year = taxYear - offset;
    const form1040InScope = offset < 3;
    const fbarInScope = offset < 6;

    const yearRates = ratesByYear[year] ?? {};
    const fbarEval = evaluateFbar(year, accounts, yearRates);
    const fatcaEval = evaluateFatca({ ...profile, taxYear: year }, fbarEval);

    let status: StreamlinedYearRow["status"] = "READY_NO_FILING";
    if (!fbarInScope) {
      status = "OUT_OF_WINDOW";
    } else if (
      fatcaEval.form8938Required ||
      (form1040InScope && fbarEval.fbarRequired)
    ) {
      status = "ACTION_REQUIRED";
    } else if (fbarEval.fbarRequired) {
      status = "FBAR_ONLY";
    }

    schedule.push({
      taxYear: year,
      form1040InScope,
      fbarInScope,
      aggregatePeakBalanceUsd: fbarEval.aggregatePeakBalanceUsd,
      aggregateYearEndBalanceUsd: fbarEval.aggregateYearEndBalanceUsd,
      fbarRequired: fbarEval.fbarRequired,
      form8938Required: fatcaEval.form8938Required,
      status,
    });
  }

  return {
    eligibleForSfop: blockers.length === 0,
    missing1040Years,
    missingFbarYears: Math.min(missingFbarYears, Math.max(0, taxYear - 2015)),
    blockers,
    schedule,
  };
}
