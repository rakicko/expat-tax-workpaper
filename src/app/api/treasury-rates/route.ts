import { NextRequest, NextResponse } from "next/server";
import { fetchTreasuryRatesForYear } from "@/lib/fx/treasury-client";

export async function GET(req: NextRequest) {
  const yearParam = Number(req.nextUrl.searchParams.get("year") ?? "2025");
  const currenciesParam =
    req.nextUrl.searchParams.get("currencies") ?? "USD,EUR,RSD,GBP";

  const taxYear = Number.isInteger(yearParam) ? yearParam : 2025;
  const currencies = currenciesParam
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

  const rates = await fetchTreasuryRatesForYear(taxYear, currencies);
  return NextResponse.json({ taxYear, rates });
}
