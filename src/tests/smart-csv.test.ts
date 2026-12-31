import { describe, expect, it } from "vitest";
import { parseSmartAccountsCsv } from "@/lib/csv/smart-import";

describe("parseSmartAccountsCsv", () => {
  it("normalizes European decimals, semicolons, and merges duplicate accounts", () => {
    const csv = [
      "Bank;Country;IBAN;Currency;Peak;Closing",
      "Raiffeisen;Serbia;RS3526500000001234;rsd;1.450.000,00;920.000,00",
      "Raiffeisen;Serbia;RS3526500000001234;RSD;1.600.000,00;950.000,00",
      "BadRow;Serbia;1234;INVALID;abc;def",
    ].join("\n");

    const res = parseSmartAccountsCsv(csv);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].currency).toBe("RSD");
    expect(res.rows[0].accountMasked).toBe("****1234");
    expect(res.rows[0].maxBalanceLocal).toBe(1600000);
    expect(res.rows[0].yearEndBalanceLocal).toBe(950000);
    expect(res.skippedCount).toBe(1);
    expect(res.mergedDuplicates).toBe(1);
  });
});
