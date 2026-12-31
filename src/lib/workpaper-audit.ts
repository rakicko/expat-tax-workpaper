import type { WorkpaperAccountLike } from "./csv-dry-run";

export type FxAuditStatus = "VERIFIED" | "FALLBACK" | "UNVERIFIED";

export interface AccountFilterCriteria {
  query?: string;
  currency?: string;
  taxYear?: number | "ALL";
  fxStatus?: FxAuditStatus | "ALL";
  onlyLocked?: boolean;
}

export function resolveAccountFxStatus(
  account: WorkpaperAccountLike,
  blockingCurrencies: string[] = []
): FxAuditStatus {
  if (account.fxSource === "LIVE") return "VERIFIED";
  if (account.fxSource === "FALLBACK") return "FALLBACK";
  const upper = String(account.currency || "").toUpperCase();
  if (blockingCurrencies.map((c) => c.toUpperCase()).includes(upper)) {
    return "FALLBACK";
  }
  return "UNVERIFIED";
}

export function filterAccounts(
  accounts: WorkpaperAccountLike[],
  criteria: AccountFilterCriteria,
  blockingCurrencies: string[] = []
): WorkpaperAccountLike[] {
  const q = (criteria.query || "").trim().toLowerCase();
  const ccy = (criteria.currency || "ALL").toUpperCase();
  const statusFilter = criteria.fxStatus || "ALL";

  return accounts.filter((acc) => {
    if (criteria.taxYear && criteria.taxYear !== "ALL" && acc.taxYear !== criteria.taxYear) {
      return false;
    }
    if (ccy !== "ALL" && acc.currency.toUpperCase() !== ccy) {
      return false;
    }
    if (criteria.onlyLocked && !acc.locked) {
      return false;
    }
    if (statusFilter !== "ALL") {
      const st = resolveAccountFxStatus(acc, blockingCurrencies);
      if (st !== statusFilter) return false;
    }
    if (q) {
      const hay = `${acc.bankName} ${acc.country} ${acc.accountNumberMasked} ${acc.currency}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function summarizeWorkpaperHealth(
  accounts: WorkpaperAccountLike[],
  blockingCurrencies: string[] = []
) {
  let verified = 0;
  let fallback = 0;
  let unverified = 0;
  let locked = 0;

  for (const acc of accounts) {
    if (acc.locked) locked += 1;
    const st = resolveAccountFxStatus(acc, blockingCurrencies);
    if (st === "VERIFIED") verified += 1;
    else if (st === "FALLBACK") fallback += 1;
    else unverified += 1;
  }

  return {
    total: accounts.length,
    verified,
    fallback,
    unverified,
    locked,
    readyForExport: fallback === 0 && unverified === 0,
  };
}
