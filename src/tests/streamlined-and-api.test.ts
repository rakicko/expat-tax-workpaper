import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { evaluateStreamlined } from "@/lib/tax-engine/streamlined";
import { POST as evaluatePost } from "@/app/api/evaluate/route";
import type { ClientProfile, ForeignAccount } from "@/lib/validation/schemas";

const PROFILE: ClientProfile = {
  clientCode: "SFOP-01",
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
    id: "a-2025",
    taxYear: 2025,
    bankName: "Bank EU",
    country: "Germany",
    accountNumberMasked: "****1001",
    accountType: "SAVINGS",
    ownership: "SOLE",
    currency: "EUR",
    maxBalanceLocal: 15_000,
    yearEndBalanceLocal: 12_000,
  },
];

describe("Streamlined & API", () => {
  it("builds 6-year schedule", () => {
    const res = evaluateStreamlined(PROFILE, 2025, ACCOUNTS, {});
    expect(res.schedule).toHaveLength(6);
  });

  it("returns 400 on invalid payload", async () => {
    const req = new NextRequest("http://localhost/api/evaluate", {
      method: "POST",
      body: JSON.stringify({ invalid: true }),
    });
    const res = await evaluatePost(req);
    expect(res.status).toBe(400);
  });

  it("evaluates valid payload", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const req = new NextRequest("http://localhost/api/evaluate", {
      method: "POST",
      body: JSON.stringify({ profile: PROFILE, accounts: ACCOUNTS }),
    });
    const res = await evaluatePost(req);
    expect(res.status).toBe(200);
    vi.unstubAllGlobals();
  });
});
