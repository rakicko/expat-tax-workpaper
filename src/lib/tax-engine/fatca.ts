import { ClientProfile } from "@/lib/validation/schemas";
import { FbarEvaluation } from "./fbar";

export interface FatcaThresholds {
  yearEndUsd: number;
  anyTimeUsd: number;
}

export interface FatcaEvaluation {
  form8938Required: boolean;
  thresholds: FatcaThresholds;
  reason: string;
}

export function getFatcaThresholds(profile: ClientProfile): FatcaThresholds {
  const isJoint = profile.filingStatus === "MFJ";
  const qualifiesAsExpat = profile.residesAbroad && profile.meetsAbroadTest;

  if (qualifiesAsExpat) {
    return isJoint
      ? { yearEndUsd: 400_000, anyTimeUsd: 600_000 }
      : { yearEndUsd: 200_000, anyTimeUsd: 300_000 };
  }

  return isJoint
    ? { yearEndUsd: 100_000, anyTimeUsd: 150_000 }
    : { yearEndUsd: 50_000, anyTimeUsd: 75_000 };
}

export function evaluateFatca(
  profile: ClientProfile,
  fbar: FbarEvaluation
): FatcaEvaluation {
  const thresholds = getFatcaThresholds(profile);
  const exceedsYearEnd = fbar.aggregateYearEndBalanceUsd > thresholds.yearEndUsd;
  const exceedsAnyTime = fbar.aggregatePeakBalanceUsd > thresholds.anyTimeUsd;
  const form8938Required = exceedsYearEnd || exceedsAnyTime;

  let reason = "Below Form 8938 thresholds.";
  if (exceedsYearEnd && exceedsAnyTime) {
    reason = `Exceeded both year-end ($${thresholds.yearEndUsd.toLocaleString()}) and peak ($${thresholds.anyTimeUsd.toLocaleString()}) thresholds.`;
  } else if (exceedsYearEnd) {
    reason = `Exceeded year-end threshold ($${thresholds.yearEndUsd.toLocaleString()}).`;
  } else if (exceedsAnyTime) {
    reason = `Exceeded peak balance threshold ($${thresholds.anyTimeUsd.toLocaleString()}).`;
  }

  return { form8938Required, thresholds, reason };
}
