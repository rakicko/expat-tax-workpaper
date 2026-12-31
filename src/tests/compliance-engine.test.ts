import { describe, expect, it } from "vitest";
import { evaluateFbar } from "@/lib/tax-engine/fbar";
import { evaluateFatca } from "@/lib/tax-engine/fatca";
import { evaluateStreamlined } from "@/lib/tax-engine/streamlined";
import type { ClientProfile, ForeignAccount } from "@/lib/validation/schemas";

const RATES = {
  EUR: {
    currency: "EUR",
    ratePerUsd: 0.92,
    recordDate: "2025-12-31",
    source: "FALLBACK_SNAPSHOT" as const,
  },
};

const PROFILE: ClientProfile = {
  clientCode: "TEST-01",
  taxYear: 2025,
  filingStatus: "SINGLE",
  residesAbroad: true,
  meetsAbroadTest: true,
  nonWillfulDeclaration: true,
  threeYear1040Filed: false,
  sixYearFbarFiled: false,
};

const ACCOUNTS: ForeignAccount[] = [
  {
    id: "1",
    taxYear: 2025,
    bankName: "Bank A",
    country: "Germany",
    accountNumberMasked: "****1111",
    accountType: "SAVINGS",
    ownership: "SOLE",
    currency: "EUR",
    maxBalanceLocal: 12_000,
    yearEndBalanceLocal: 9_000,
  },
];

describe("Compliance engine", () => {
  it("flags FBAR above $10,000 aggregate peak", () => {
    const fbar = evaluateFbar(2025, ACCOUNTS, RATES);
    expect(fbar.aggregatePeakBalanceUsd).toBeGreaterThan(10_000);
    expect(fbar.fbarRequired).toBe(true);
  });

  it("applies expat FATCA thresholds for Single filers", () => {
    const fbar = evaluateFbar(2025, ACCOUNTS, RATES);
    const fatca = evaluateFatca(PROFILE, fbar);
    expect(fatca.thresholds.yearEndUsd).toBe(200_000);
    expect(fatca.form8938Required).toBe(false);
  });

  it("evaluates Streamlined eligibility", () => {
    const sfop = evaluateStreamlined(PROFILE, 2025);
    expect(sfop.eligibleForSfop).toBe(true);
    expect(sfop.missing1040Years).toBe(3);
  });
});
