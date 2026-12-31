export interface ResolvedRate {
  rate: number;
  source: string;
  asOf: string;
}

const STATIC_USD_MULTIPLIERS: Record<string, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  CHF: 1.13,
  RSD: 0.0093,
  CAD: 0.72,
  AUD: 0.66,
  JPY: 0.0065,
  SEK: 0.095,
  NOK: 0.092,
};

function toFinitePositiveNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function extractCandidateMap(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const candidates = [obj.rates, obj.byCurrency, obj.entries, obj.data, obj];

  const merged: Record<string, unknown> = {};
  for (const cand of candidates) {
    if (!cand || typeof cand !== "object" || Array.isArray(cand)) continue;
    for (const [k, v] of Object.entries(cand as Record<string, unknown>)) {
      if (merged[k] === undefined) merged[k] = v;
    }
  }
  return merged;
}

export function resolveRateToUsd(rawRates: unknown, currency: string): ResolvedRate {
  const ccy = currency.trim().toUpperCase();
  if (ccy === "USD") {
    return { rate: 1, source: "PARITY_USD", asOf: "" };
  }

  const map = extractCandidateMap(rawRates);
  const entry = map[ccy] ?? map[currency];

  if (entry && typeof entry === "object") {
    const e = entry as Record<string, unknown>;
    const rate =
      toFinitePositiveNumber(e.usdPerUnit) ??
      toFinitePositiveNumber(e.rateToUsd) ??
      toFinitePositiveNumber(e.rate) ??
      toFinitePositiveNumber(e.ratePerUsd);

    if (rate !== null) {
      const source =
        typeof e.source === "string" && e.source.trim()
          ? e.source.trim()
          : "TREASURY";
      const asOf =
        typeof e.asOf === "string"
          ? e.asOf
          : typeof e.recordDate === "string"
            ? e.recordDate
            : "";
      return { rate, source, asOf };
    }
  }

  const directNum = toFinitePositiveNumber(entry);
  if (directNum !== null) {
    return { rate: directNum, source: "TREASURY", asOf: "" };
  }

  if (STATIC_USD_MULTIPLIERS[ccy] !== undefined) {
    return {
      rate: STATIC_USD_MULTIPLIERS[ccy],
      source: "STATIC_FALLBACK",
      asOf: "fallback-approx",
    };
  }

  return { rate: 1, source: "FALLBACK_PARITY", asOf: "" };
}
