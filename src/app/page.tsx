"use client";

import { useState } from "react";
import type { ClientProfile, ForeignAccount } from "@/lib/validation/schemas";
import { maskAccountNumber } from "@/lib/validation/schemas";
import type { StreamlinedAssessment } from "@/lib/tax-engine/streamlined";
import {
  type CsvParseError,
  MAX_CSV_BYTES,
  parseForeignAccountsCsv,
} from "@/lib/parsers/statement-csv";

const INITIAL_PROFILE: ClientProfile = {
  clientCode: "EXP-2025-001",
  taxYear: 2025,
  filingStatus: "SINGLE",
  residesAbroad: true,
  meetsAbroadTest: true,
  nonWillfulDeclaration: true,
  threeYear1040Filed: false,
  sixYearFbarFiled: false,
};

const INITIAL_ACCOUNTS: ForeignAccount[] = [
  {
    id: "acc-1",
    taxYear: 2025,
    bankName: "Raiffeisen Bank",
    country: "Serbia",
    accountNumberMasked: maskAccountNumber("RS35265000000012345678"),
    accountType: "CHECKING",
    ownership: "SOLE",
    currency: "RSD",
    maxBalanceLocal: 1_450_000,
    yearEndBalanceLocal: 920_000,
  },
];

export default function HomePage() {
  const [profile] = useState<ClientProfile>(INITIAL_PROFILE);
  const [accounts, setAccounts] = useState<ForeignAccount[]>(INITIAL_ACCOUNTS);
  const [csvErrors, setCsvErrors] = useState<CsvParseError[]>([]);
  const [streamlined, setStreamlined] = useState<StreamlinedAssessment | null>(
    null
  );
  const [evaluating, setEvaluating] = useState(false);
  const [downloading, setDownloading] = useState(false);

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvErrors([{ row: 0, message: "Only .csv files are accepted." }]);
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setCsvErrors([{ row: 0, message: "File exceeds 1 MB limit." }]);
      return;
    }

    const text = await file.text();
    const result = parseForeignAccountsCsv(text, profile.taxYear);
    setCsvErrors(result.errors);
    if (result.accounts.length > 0) {
      setAccounts(result.accounts);
    }
  }

  async function handleEvaluate() {
    setEvaluating(true);
    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, accounts }),
      });
      if (!res.ok) throw new Error("Evaluation failed");
      const data = (await res.json()) as { streamlined: StreamlinedAssessment };
      setStreamlined(data.streamlined);
    } finally {
      setEvaluating(false);
    }
  }

  async function handleExportXlsx() {
    setDownloading(true);
    try {
      const res = await fetch("/api/export-workpaper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, accounts }),
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `workpaper_${profile.clientCode}_${profile.taxYear}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl p-8 space-y-6">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wider text-neutral-500">
          Zero-PII Demo Mode • U.S. Treasury FX + Workpaper Engine
        </p>
        <h1 className="text-2xl font-semibold">
          Expat Tax Compliance Workpaper ({profile.taxYear})
        </h1>
      </header>

      <section className="rounded-lg border p-4 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-medium">Import Foreign Accounts (CSV)</h2>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvUpload}
            className="text-sm"
          />
        </div>
        {csvErrors.length > 0 && (
          <ul className="rounded bg-red-50 p-3 text-xs text-red-700 space-y-1">
            {csvErrors.map((err, i) => (
              <li key={`${err.row}-${i}`}>
                Row {err.row}: {err.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={handleEvaluate}
          disabled={evaluating}
          className="rounded border border-black px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {evaluating ? "Evaluating..." : "Run Compliance Evaluation"}
        </button>
        <button
          onClick={handleExportXlsx}
          disabled={downloading}
          className="rounded bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {downloading
            ? "Generating .xlsx..."
            : "Export Audit-Ready Workpaper (.xlsx)"}
        </button>
      </div>

      {streamlined && (
        <section className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">
              Streamlined Offshore Schedule (3-Yr 1040 / 6-Yr FBAR)
            </h2>
            <span className="text-xs font-medium">
              SFOP Eligible: {streamlined.eligibleForSfop ? "YES" : "NO"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-4">Year</th>
                  <th className="py-2 pr-4">1040 (3-Yr)</th>
                  <th className="py-2 pr-4">FBAR (6-Yr)</th>
                  <th className="py-2 pr-4">Peak USD</th>
                  <th className="py-2 pr-4">FBAR</th>
                  <th className="py-2 pr-4">8938</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {streamlined.schedule.map((row) => (
                  <tr key={row.taxYear} className="border-b last:border-0">
                    <td className="py-2 pr-4 font-mono">{row.taxYear}</td>
                    <td className="py-2 pr-4">
                      {row.form1040InScope ? "Yes" : "No"}
                    </td>
                    <td className="py-2 pr-4">
                      {row.fbarInScope ? "Yes" : "No"}
                    </td>
                    <td className="py-2 pr-4 font-mono">
                      ${row.aggregatePeakBalanceUsd.toLocaleString()}
                    </td>
                    <td className="py-2 pr-4">
                      {row.fbarRequired ? "REQ" : "-"}
                    </td>
                    <td className="py-2 pr-4">
                      {row.form8938Required ? "REQ" : "-"}
                    </td>
                    <td className="py-2">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
