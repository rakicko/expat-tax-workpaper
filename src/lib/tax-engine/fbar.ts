import { FxRateEntry } from "@/lib/fx/fallback-rates";
import { ForeignAccount } from "@/lib/validation/schemas";

export const FBAR_THRESHOLD_USD = 10_000;

export interface EvaluatedAccount extends ForeignAccount {
  fxRateUsed: number;
  fxSource: FxRateEntry["source"];
  fxDate: string;
  maxBalanceUsd: number;
  yearEndBalanceUsd: number;
}

export interface FbarEvaluation {
  taxYear: number;
  aggregatePeakBalanceUsd: number;
  aggregateYearEndBalanceUsd: number;
  fbarRequired: boolean;
  accounts: EvaluatedAccount[];
}

export function evaluateFbar(
  taxYear: number,
  accounts: ForeignAccount[],
  rates: Record<string, FxRateEntry>
): FbarEvaluation {
  const yearAccounts = accounts.filter((a) => a.taxYear === taxYear);

  const evaluated: EvaluatedAccount[] = yearAccounts.map((acc) => {
    const rateEntry = rates[acc.currency] ?? {
      currency: acc.currency,
      ratePerUsd: 1,
      recordDate: `${taxYear}-12-31`,
      source: "FALLBACK_SNAPSHOT" as const,
    };

    const maxBalanceUsd = round2(acc.maxBalanceLocal / rateEntry.ratePerUsd);
    const yearEndBalanceUsd = round2(
      acc.yearEndBalanceLocal / rateEntry.ratePerUsd
    );

    return {
      ...acc,
      fxRateUsed: rateEntry.ratePerUsd,
      fxSource: rateEntry.source,
      fxDate: rateEntry.recordDate,
      maxBalanceUsd,
      yearEndBalanceUsd,
    };
  });

  const aggregatePeakBalanceUsd = round2(
    evaluated.reduce((sum, a) => sum + a.maxBalanceUsd, 0)
  );
  const aggregateYearEndBalanceUsd = round2(
    evaluated.reduce((sum, a) => sum + a.yearEndBalanceUsd, 0)
  );

  return {
    taxYear,
    aggregatePeakBalanceUsd,
    aggregateYearEndBalanceUsd,
    fbarRequired: aggregatePeakBalanceUsd > FBAR_THRESHOLD_USD,
    accounts: evaluated,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
