import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ClientProfileSchema,
  ForeignAccountSchema,
} from "@/lib/validation/schemas";
import { fetchTreasuryRatesForYear } from "@/lib/fx/treasury-client";
import { evaluateFbar } from "@/lib/tax-engine/fbar";
import { evaluateFatca } from "@/lib/tax-engine/fatca";
import { evaluateStreamlined } from "@/lib/tax-engine/streamlined";

const EvaluateRequestSchema = z.object({
  profile: ClientProfileSchema,
  accounts: z.array(ForeignAccountSchema).max(2000),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const parsed = EvaluateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { profile, accounts } = parsed.data;
  const years = Array.from(
    new Set([
      profile.taxYear,
      ...accounts.map((a) => a.taxYear),
      ...Array.from({ length: 6 }, (_, i) => profile.taxYear - i),
    ])
  );

  const currencies = Array.from(
    new Set(["USD", ...accounts.map((a) => a.currency)])
  );

  const ratesByYear: Record<
    number,
    Awaited<ReturnType<typeof fetchTreasuryRatesForYear>>
  > = {};

  await Promise.all(
    years.map(async (year) => {
      ratesByYear[year] = await fetchTreasuryRatesForYear(year, currencies);
    })
  );

  const activeRates = ratesByYear[profile.taxYear] ?? {};
  const fbar = evaluateFbar(profile.taxYear, accounts, activeRates);
  const fatca = evaluateFatca(profile, fbar);
  const streamlined = evaluateStreamlined(
    profile,
    profile.taxYear,
    accounts,
    ratesByYear
  );

  return NextResponse.json({
    taxYear: profile.taxYear,
    fbar,
    fatca,
    streamlined,
    ratesByYear,
  });
}
