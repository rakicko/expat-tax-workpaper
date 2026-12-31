export interface CpaSummaryAccountInput {
  currency?: string;
  maxBalanceLocal?: number;
  yearEndBalanceLocal?: number;
}

export interface BuildAnonymizedCpaSummaryInput {
  taxYear: number;
  accounts: CpaSummaryAccountInput[];
  fxAuditSummaryMessage?: string;
}

export function buildAnonymizedCpaSummary(
  input: BuildAnonymizedCpaSummaryInput
): string {
  const list = Array.isArray(input.accounts) ? input.accounts : [];
  const byCurrency = new Map<
    string,
    { count: number; maxLocal: number; endLocal: number }
  >();

  for (const acc of list) {
    const ccy = String(acc.currency || "UNK").trim().toUpperCase() || "UNK";
    const cur = byCurrency.get(ccy) ?? { count: 0, maxLocal: 0, endLocal: 0 };
    cur.count += 1;
    cur.maxLocal += Number(acc.maxBalanceLocal) || 0;
    cur.endLocal += Number(acc.yearEndBalanceLocal) || 0;
    byCurrency.set(ccy, cur);
  }

  const lines = [
    `1040 Abroad — Anonymized CPA Summary (Tax Year: ${input.taxYear})`,
    `Accounts count: ${list.length}`,
    ...Array.from(byCurrency.entries()).map(
      ([ccy, v]) =>
        `- ${ccy}: ${v.count} acct(s), max=${v.maxLocal.toFixed(2)}, yearEnd=${v.endLocal.toFixed(2)}`
    ),
    ...(input.fxAuditSummaryMessage
      ? [`FX Audit: ${input.fxAuditSummaryMessage}`]
      : []),
    "PII omitted: client name, code, full account/IBAN numbers.",
  ];

  return lines.join("\n");
}
