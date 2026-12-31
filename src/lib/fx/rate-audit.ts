export type FxTrustLevel = "verified" | "fallback" | "unverified";

export interface CurrencyRateAuditItem {
  currency: string;
  rate: number;
  source: string;
  asOf: string;
  trust: FxTrustLevel;
  reason?: string;
}

export interface FxExportAudit {
  status: "ok" | "warning" | "blocking";
  items: CurrencyRateAuditItem[];
  fallbackCurrencies: string[];
  blockingCurrencies: string[];
  summaryMessage: string;
}

const VERIFIED_SOURCES = new Set(["LIVE_TREASURY_API", "PARITY_USD"]);

export function auditFxRatesForExport(
  items: Array<{ currency: string; rate: number; source: string; asOf?: string }>
): FxExportAudit {
  const audited: CurrencyRateAuditItem[] = items.map((item) => {
    const currency = item.currency.trim().toUpperCase();
    const source = (item.source || "UNKNOWN").trim();
    const asOf = (item.asOf || "").trim();

    if (source === "FALLBACK_PARITY") {
      return {
        currency,
        rate: item.rate,
        source,
        asOf,
        trust: "unverified",
        reason: "Nepoznata valuta je pala na 1:1 paritet — obavezna provjera.",
      };
    }

    if (!VERIFIED_SOURCES.has(source)) {
      return {
        currency,
        rate: item.rate,
        source,
        asOf,
        trust: "fallback",
        reason:
          source === "STATIC_FALLBACK"
            ? "Koristi se statička aproksimacija umjesto Treasury kursa."
            : "Koristi se lokalni snapshot umjesto svježeg Treasury odgovora.",
      };
    }

    return {
      currency,
      rate: item.rate,
      source,
      asOf,
      trust: "verified",
    };
  });

  const blockingCurrencies = audited
    .filter((x) => x.trust === "unverified")
    .map((x) => x.currency);

  const fallbackCurrencies = audited
    .filter((x) => x.trust !== "verified")
    .map((x) => x.currency);

  const status: FxExportAudit["status"] =
    blockingCurrencies.length > 0
      ? "blocking"
      : fallbackCurrencies.length > 0
        ? "warning"
        : "ok";

  const summaryMessage =
    status === "ok"
      ? "Svi kursevi su potvrđeni preko U.S. Treasury izvora."
      : status === "blocking"
        ? `Zaustavljeno/rizično: ${blockingCurrencies.join(", ")} nema validan FX kurs (1:1 fallback).`
        : `Upozorenje: ${fallbackCurrencies.join(", ")} koristi fallback kurs — provjeri prije predaje.`;

  return {
    status,
    items: audited,
    fallbackCurrencies,
    blockingCurrencies,
    summaryMessage,
  };
}
