export interface WorkpaperAccountLike {
  id: string;
  taxYear: number;
  bankName: string;
  country: string;
  accountNumberMasked: string;
  accountType: "CHECKING" | "SAVINGS" | "BROKERAGE" | "PENSION" | "OTHER";
  ownership: "SOLE" | "JOINT_US_SPOUSE" | "JOINT_NRA_SPOUSE" | "SIGNATURE_ONLY";
  currency: string;
  maxBalanceLocal: number;
  yearEndBalanceLocal: number;
  locked?: boolean;
  fxSource?: "LIVE" | "FALLBACK" | "UNVERIFIED";
}

export interface SmartCsvRowLike {
  taxYear?: number;
  bank: string;
  country: string;
  accountMasked: string;
  currency: string;
  maxBalanceLocal: number;
  yearEndBalanceLocal: number;
}

export interface CsvDryRunReport {
  totalParsed: number;
  newRows: WorkpaperAccountLike[];
  mergedCount: number;
  skippedCount: number;
  mergedAccounts: WorkpaperAccountLike[];
  reasons: string[];
}

function makeKey(a: {
  taxYear: number;
  bankName: string;
  accountNumberMasked: string;
  currency: string;
}): string {
  return [
    a.taxYear,
    a.bankName.trim().toUpperCase(),
    a.accountNumberMasked.trim().toUpperCase(),
    a.currency.trim().toUpperCase(),
  ].join("|");
}

export function buildCsvDryRun(
  existing: WorkpaperAccountLike[],
  incoming: SmartCsvRowLike[],
  fallbackTaxYear: number
): CsvDryRunReport {
  const current = Array.isArray(existing) ? existing.map((x) => ({ ...x })) : [];
  const indexByKey = new Map<string, number>();
  current.forEach((acc, idx) => indexByKey.set(makeKey(acc), idx));

  const newRows: WorkpaperAccountLike[] = [];
  const reasons: string[] = [];
  let mergedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < incoming.length; i += 1) {
    const row = incoming[i];
    const bankName = String(row.bank || "").trim();
    const currency = String(row.currency || "").trim().toUpperCase();
    const maxLocal = Number(row.maxBalanceLocal);
    const endLocal = Number(row.yearEndBalanceLocal);

    if (!bankName || !currency || Number.isNaN(maxLocal) || Number.isNaN(endLocal)) {
      skippedCount += 1;
      reasons.push(`Red ${i + 1}: preskočen zbog nedostajuće banke, valute ili iznosa.`);
      continue;
    }

    const candidate: WorkpaperAccountLike = {
      id: `csv-${Date.now()}-${i}`,
      taxYear: row.taxYear ?? fallbackTaxYear,
      bankName,
      country: String(row.country || "XX").trim().toUpperCase(),
      accountNumberMasked: String(row.accountMasked || "****").trim() || "****",
      accountType: "CHECKING",
      ownership: "SOLE",
      currency,
      maxBalanceLocal: maxLocal,
      yearEndBalanceLocal: endLocal,
      locked: false,
      fxSource: "UNVERIFIED",
    };

    const key = makeKey(candidate);
    const existingIdx = indexByKey.get(key);

    if (existingIdx !== undefined) {
      const target = current[existingIdx];
      if (target.locked) {
        skippedCount += 1;
        reasons.push(`Red ${i + 1}: račun ${bankName} (${currency}) je zaključan — nije prepisan.`);
        continue;
      }
      target.maxBalanceLocal = Math.max(target.maxBalanceLocal, candidate.maxBalanceLocal);
      target.yearEndBalanceLocal = candidate.yearEndBalanceLocal;
      mergedCount += 1;
    } else {
      current.push(candidate);
      newRows.push(candidate);
      indexByKey.set(key, current.length - 1);
    }
  }

  return {
    totalParsed: incoming.length,
    newRows,
    mergedCount,
    skippedCount,
    mergedAccounts: current,
    reasons,
  };
}
