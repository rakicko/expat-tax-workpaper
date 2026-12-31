export interface FxRateEntry {
  currency: string;
  ratePerUsd: number;
  recordDate: string;
  source: "LIVE_TREASURY_API" | "FALLBACK_SNAPSHOT";
}

export const FALLBACK_RATES_BY_YEAR: Record<number, Record<string, number>> = {
  2025: { USD: 1, EUR: 0.92, RSD: 108.0, GBP: 0.79, CHF: 0.88, CAD: 1.39 },
  2024: { USD: 1, EUR: 0.96, RSD: 112.2, GBP: 0.8, CHF: 0.9, CAD: 1.44 },
  2023: { USD: 1, EUR: 0.905, RSD: 106.1, GBP: 0.785, CHF: 0.84, CAD: 1.32 },
};
