export function resolveRateToUsd(
  rates: Record<string, unknown>,
  currency: string
): { rate: number; source: string; asOf: string } {
  const code = currency.toUpperCase();
  if (code === "USD") {
    return { rate: 1, source: "PARITY_USD", asOf: "N/A" };
  }
  const raw = rates[code];
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return { rate: raw, source: "TREASURY", asOf: "" };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const candidate =
      obj.usdPerUnit ?? obj.rateToUsd ?? obj.rate ?? obj.exchangeRate ?? obj.value;
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
      return {
        rate: candidate,
        source: typeof obj.source === "string" ? obj.source : "TREASURY",
        asOf: typeof obj.asOf === "string" ? obj.asOf : typeof obj.effectiveDate === "string" ? obj.effectiveDate : "",
      };
    }
  }
  return { rate: 1, source: "FALLBACK_PARITY", asOf: "" };
}
