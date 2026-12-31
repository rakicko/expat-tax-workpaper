import { describe, expect, it } from "vitest";
import { buildAnonymizedCpaSummary } from "@/lib/cpa-summary";

describe("buildAnonymizedCpaSummary", () => {
  it("aggregates balances by currency without leaking PII or account identifiers", () => {
    const summary = buildAnonymizedCpaSummary({
      taxYear: 2025,
      accounts: [
        { currency: "eur", maxBalanceLocal: 1200, yearEndBalanceLocal: 900 },
        { currency: "EUR", maxBalanceLocal: 800, yearEndBalanceLocal: 500 },
        { currency: "RSD", maxBalanceLocal: 100000, yearEndBalanceLocal: 75000 },
      ],
      fxAuditSummaryMessage: "Upozorenje: RSD koristi fallback kurs.",
    });

    expect(summary).toContain("Tax Year: 2025");
    expect(summary).toContain("Accounts count: 3");
    expect(summary).toContain("- EUR: 2 acct(s), max=2000.00, yearEnd=1400.00");
    expect(summary).toContain("- RSD: 1 acct(s), max=100000.00, yearEnd=75000.00");
    expect(summary).toContain("FX Audit: Upozorenje: RSD koristi fallback kurs.");
    expect(summary).toContain("PII omitted:");
    expect(summary).not.toMatch(/RS35\d+|clientCode|Rakicevic/i);
  });

  it("handles empty accounts and normalizes unknown currencies", () => {
    expect(buildAnonymizedCpaSummary({ taxYear: 2025, accounts: [] })).toContain(
      "Accounts count: 0"
    );
    const summary = buildAnonymizedCpaSummary({
      taxYear: 2025,
      accounts: [{ currency: "", maxBalanceLocal: 10, yearEndBalanceLocal: 5 }],
    });
    expect(summary).toContain("- UNK: 1 acct(s), max=10.00, yearEnd=5.00");
  });
});
