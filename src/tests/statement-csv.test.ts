import { describe, expect, it } from "vitest";
import { parseForeignAccountsCsv } from "@/lib/parsers/statement-csv";

const VALID_CSV = `tax_year,bank_name,country,account_number,account_type,ownership,currency,max_balance_local,year_end_balance_local
2025,Raiffeisen Bank,Serbia,RS35265000000012345678,CHECKING,SOLE,RSD,1450000,920000
2025,N26 Bank,Germany,DE89370400440532013000,SAVINGS,JOINT_NRA_SPOUSE,EUR,18500,14200`;

describe("parseForeignAccountsCsv", () => {
  it("parses valid CSV rows and masks account numbers", () => {
    const result = parseForeignAccountsCsv(VALID_CSV, 2025);
    expect(result.errors).toHaveLength(0);
    expect(result.accounts).toHaveLength(2);
    expect(result.accounts[0].accountNumberMasked).toBe("****5678");
  });

  it("neutralizes CSV formula injection", () => {
    const csv = `tax_year,bank_name,country,account_number,account_type,ownership,currency,max_balance_local,year_end_balance_local
2025,=cmd|'/C calc'!A0,Serbia,123456789,CHECKING,SOLE,RSD,100000,50000`;
    const result = parseForeignAccountsCsv(csv, 2025);
    expect(result.accounts[0].bankName.startsWith("'")).toBe(true);
  });
});
