import { FALLBACK_RATES_BY_YEAR, FxRateEntry } from "./fallback-rates";

const TREASURY_ENDPOINT =
  "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange";

interface TreasuryRow {
  country_currency_desc?: string;
  exchange_rate?: string;
  record_date?: string;
}

const CURRENCY_ALIASES: Record<string, string[]> = {
  EUR: ["Euro Zone-Euro", "Euro"],
  RSD: ["Serbia-Dinar", "Dinar"],
  GBP: ["United Kingdom-Pound", "Pound"],
  CHF: ["Switzerland-Franc", "Franc"],
  CAD: ["Canada-Dollar"],
};

export async function fetchTreasuryRatesForYear(
  taxYear: number,
  currencies: string[]
): Promise<Record<string, FxRateEntry>> {
  const uniqueCurrencies = Array.from(
    new Set(currencies.map((c) => c.toUpperCase()))
  );
  const result: Record<string, FxRateEntry> = {};

  for (const currency of uniqueCurrencies) {
    if (currency === "USD") {
      result.USD = {
        currency: "USD",
        ratePerUsd: 1,
        recordDate: `${taxYear}-12-31`,
        source: "LIVE_TREASURY_API",
      };
      continue;
    }

    try {
      const url = new URL(TREASURY_ENDPOINT);
      url.searchParams.set(
        "filter",
        `record_date:lte:${taxYear}-12-31,record_date:gte:${taxYear}-01-01`
      );
      url.searchParams.set("sort", "-record_date");
      url.searchParams.set("page[size]", "500");

      const res = await fetch(url.toString(), {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) throw new Error(`Treasury HTTP ${res.status}`);
      const json = (await res.json()) as { data?: TreasuryRow[] };
      const rows = json.data ?? [];

      const aliases = CURRENCY_ALIASES[currency] ?? [currency];
      const match = rows.find((row) =>
        aliases.some((alias) =>
          (row.country_currency_desc ?? "")
            .toLowerCase()
            .includes(alias.toLowerCase())
        )
      );

      const parsedRate = match?.exchange_rate ? Number(match.exchange_rate) : NaN;
      if (match && Number.isFinite(parsedRate) && parsedRate > 0) {
        result[currency] = {
          currency,
          ratePerUsd: parsedRate,
          recordDate: match.record_date ?? `${taxYear}-12-31`,
          source: "LIVE_TREASURY_API",
        };
        continue;
      }
      throw new Error(`No Treasury match for ${currency} in ${taxYear}`);
    } catch {
      const yearFallback =
        FALLBACK_RATES_BY_YEAR[taxYear] ?? FALLBACK_RATES_BY_YEAR[2025];
      result[currency] = {
        currency,
        ratePerUsd: yearFallback[currency] ?? 1,
        recordDate: `${taxYear}-12-31`,
        source: "FALLBACK_SNAPSHOT",
      };
    }
  }

  return result;
}
