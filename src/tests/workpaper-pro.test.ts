import { describe, expect, it } from "vitest";
import { buildCsvDryRun, type WorkpaperAccountLike } from "@/lib/csv-dry-run";
import { filterAccounts, summarizeWorkpaperHealth } from "@/lib/workpaper-audit";

const baseAccounts: WorkpaperAccountLike[] = [
  {
    id: "1",
    taxYear: 2025,
    bankName: "Raiffeisen",
    country: "RS",
    accountNumberMasked: "****1234",
    accountType: "CHECKING",
    ownership: "SOLE",
    currency: "EUR",
    maxBalanceLocal: 1000,
    yearEndBalanceLocal: 800,
    locked: false,
    fxSource: "LIVE",
  },
  {
    id: "2",
    taxYear: 2025,
    bankName: "Wise",
    country: "BE",
    accountNumberMasked: "****9999",
    accountType: "SAVINGS",
    ownership: "SOLE",
    currency: "RSD",
    maxBalanceLocal: 50000,
    yearEndBalanceLocal: 40000,
    locked: true,
    fxSource: "FALLBACK",
  },
];

describe("workpaper pro modules", () => {
  it("merges duplicates, respects locked rows, and skips invalid rows in dry-run", () => {
    const report = buildCsvDryRun(
      baseAccounts,
      [
        {
          taxYear: 2025,
          bank: "Raiffeisen",
          country: "RS",
          accountMasked: "****1234",
          currency: "EUR",
          maxBalanceLocal: 2500,
          yearEndBalanceLocal: 1900,
        },
        {
          taxYear: 2025,
          bank: "Wise",
          country: "BE",
          accountMasked: "****9999",
          currency: "RSD",
          maxBalanceLocal: 90000,
          yearEndBalanceLocal: 85000,
        },
        {
          taxYear: 2025,
          bank: "",
          country: "DE",
          accountMasked: "****0000",
          currency: "EUR",
          maxBalanceLocal: Number.NaN,
          yearEndBalanceLocal: 0,
        },
      ],
      2025
    );

    expect(report.mergedCount).toBe(1);
    expect(report.skippedCount).toBe(2);
    expect(report.mergedAccounts[0].maxBalanceLocal).toBe(2500);
    expect(report.mergedAccounts[0].yearEndBalanceLocal).toBe(1900);
    expect(report.mergedAccounts[1].maxBalanceLocal).toBe(50000);
  });

  it("filters accounts and summarizes export readiness", () => {
    const filtered = filterAccounts(baseAccounts, { query: "wise", fxStatus: "FALLBACK" }, ["RSD"]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].bankName).toBe("Wise");

    const health = summarizeWorkpaperHealth(baseAccounts, ["RSD"]);
    expect(health.total).toBe(2);
    expect(health.verified).toBe(1);
    expect(health.fallback).toBe(1);
    expect(health.locked).toBe(1);
    expect(health.readyForExport).toBe(false);
  });

  it("keeps locked accounts untouched during dry-run merge", () => {
    const lockedAccounts: WorkpaperAccountLike[] = [
      {
        id: "locked-1",
        taxYear: 2025,
        bankName: "Erste",
        country: "RS",
        accountNumberMasked: "****4321",
        accountType: "CHECKING",
        ownership: "SOLE",
        currency: "EUR",
        maxBalanceLocal: 3200,
        yearEndBalanceLocal: 2950,
        locked: true,
        fxSource: "LIVE",
      },
    ];

    const report = buildCsvDryRun(
      lockedAccounts,
      [
        {
          taxYear: 2025,
          bank: "Erste",
          country: "RS",
          accountMasked: "****4321",
          currency: "EUR",
          maxBalanceLocal: 9999,
          yearEndBalanceLocal: 8888,
        },
      ],
      2025
    );

    expect(report.mergedCount).toBe(0);
    expect(report.skippedCount).toBe(1);
    expect(report.newRows).toHaveLength(0);
    expect(report.mergedAccounts[0]).toMatchObject({
      id: "locked-1",
      maxBalanceLocal: 3200,
      yearEndBalanceLocal: 2950,
      locked: true,
    });
    expect(report.reasons.some((r) => r.includes("zaključan"))).toBe(true);
  });

  it("filters only locked accounts when onlyLocked is true", () => {
    const lockedOnly = filterAccounts(baseAccounts, { onlyLocked: true });
    expect(lockedOnly).toHaveLength(1);
    expect(lockedOnly[0].id).toBe("2");
    expect(lockedOnly[0].locked).toBe(true);

    const lockedEur = filterAccounts(baseAccounts, {
      onlyLocked: true,
      currency: "EUR",
    });
    expect(lockedEur).toHaveLength(0);
  });

  it("filters accounts by combined taxYear, currency, and fxStatus", () => {
    const matched = filterAccounts(
      baseAccounts,
      {
        taxYear: 2025,
        currency: "RSD",
        fxStatus: "FALLBACK",
      },
      ["RSD"]
    );
    expect(matched).toHaveLength(1);
    expect(matched[0].id).toBe("2");

    const mismatched = filterAccounts(
      baseAccounts,
      {
        taxYear: 2024,
        currency: "RSD",
        fxStatus: "FALLBACK",
      },
      ["RSD"]
    );
    expect(mismatched).toHaveLength(0);

    const allVerified = filterAccounts(
      baseAccounts,
      {
        taxYear: "ALL",
        currency: "ALL",
        fxStatus: "VERIFIED",
      },
      ["RSD"]
    );
    expect(allVerified).toHaveLength(1);
    expect(allVerified[0].id).toBe("1");
  });
});
