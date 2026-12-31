export interface NormalizedAccountRow {
  bank: string;
  country: string;
  accountMasked: string;
  currency: string;
  maxBalanceLocal: number;
  yearEndBalanceLocal: number;
  taxYear?: number;
}

export interface SmartCsvReport {
  rows: NormalizedAccountRow[];
  skippedCount: number;
  mergedDuplicates: number;
  warnings: string[];
}

function parseLocalizedNumber(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,-]/g, "").trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    normalized =
      cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    normalized =
      parts.length === 2 && parts[1].length <= 2
        ? `${parts[0].replace(/\./g, "")}.${parts[1]}`
        : cleaned.replace(/,/g, "");
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseSmartAccountsCsv(csvText: string): SmartCsvReport {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const warnings: string[] = [];
  if (lines.length < 2) {
    return { rows: [], skippedCount: 0, mergedDuplicates: 0, warnings: ["CSV nema podatke."] };
  }

  const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());

  const idx = (keys: string[]) => headers.findIndex((h) => keys.some((k) => h.includes(k)));
  const iBank = idx(["bank", "institution", "provider"]);
  const iCountry = idx(["country", "jurisdiction"]);
  const iAcc = idx(["account", "iban", "mask"]);
  const iCcy = idx(["ccy", "currency", "curr"]);
  const iMax = idx(["max", "peak", "high"]);
  const iYearEnd = idx(["year", "end", "closing", "balance"]);
  const iYear = idx(["tax_year", "year"]);

  const map = new Map<string, NormalizedAccountRow>();
  let skippedCount = 0;
  let mergedDuplicates = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const currency = (cols[iCcy] ?? "").replace(/[^a-zA-Z]/g, "").toUpperCase();
    const maxVal = parseLocalizedNumber(cols[iMax] ?? "");
    const endVal = parseLocalizedNumber(cols[iYearEnd] ?? cols[iMax] ?? "");

    if (currency.length !== 3 || maxVal === null || endVal === null) {
      skippedCount++;
      continue;
    }

    const bank = (cols[iBank] ?? "Foreign Bank").replace(/^["']|["']$/g, "") || "Foreign Bank";
    const country = (cols[iCountry] ?? "Unknown").replace(/^["']|["']$/g, "") || "Unknown";
    const rawAcc = (cols[iAcc] ?? "").replace(/[^a-zA-Z0-9*]/g, "");
    const accountMasked = rawAcc.length >= 4 ? `****${rawAcc.slice(-4)}` : "****0000";
    const taxYearNum = iYear >= 0 ? Number(cols[iYear]) : NaN;

    const row: NormalizedAccountRow = {
      bank,
      country,
      accountMasked,
      currency,
      maxBalanceLocal: Math.max(maxVal, endVal),
      yearEndBalanceLocal: endVal,
      ...(Number.isFinite(taxYearNum) && taxYearNum >= 2000 ? { taxYear: taxYearNum } : {}),
    };

    const key = `${bank.toLowerCase()}|${accountMasked}|${currency}|${row.taxYear ?? ""}`;
    const existing = map.get(key);
    if (existing) {
      existing.maxBalanceLocal = Math.max(existing.maxBalanceLocal, row.maxBalanceLocal);
      existing.yearEndBalanceLocal = row.yearEndBalanceLocal;
      mergedDuplicates++;
    } else {
      map.set(key, row);
    }
  }

  if (skippedCount > 0) {
    warnings.push(`Preskočeno redova zbog neispravne valute ili iznosa: ${skippedCount}.`);
  }
  if (mergedDuplicates > 0) {
    warnings.push(`Spojeno duplih stavki istog računa: ${mergedDuplicates}.`);
  }

  return {
    rows: Array.from(map.values()),
    skippedCount,
    mergedDuplicates,
    warnings,
  };
}
