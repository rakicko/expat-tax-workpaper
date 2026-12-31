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

interface EvalResponse {
  taxYear: number;
  fbar: {
    aggregatePeakBalanceUsd: number;
    aggregateYearEndBalanceUsd: number;
    fbarRequired: boolean;
  };
  fatca: {
    form8938Required: boolean;
    thresholds: { yearEndUsd: number; anyTimeUsd: number };
    reason: string;
  };
  streamlined: StreamlinedAssessment;
}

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
  const [evalData, setEvalData] = useState<EvalResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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
      setStatusMsg(`Loaded ${result.accounts.length} accounts from ${file.name}.`);
    }
  }

  async function loadSampleCsv() {
    setStatusMsg(null);
    const res = await fetch("/sample-expat-accounts.csv");
    const text = await res.text();
    const result = parseForeignAccountsCsv(text, profile.taxYear);
    setCsvErrors(result.errors);
    if (result.accounts.length > 0) {
      setAccounts(result.accounts);
      setStatusMsg(`Loaded ${result.accounts.length} sample accounts.`);
    }
  }

  async function handleEvaluate() {
    setEvaluating(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, accounts }),
      });
      if (!res.ok) throw new Error("Evaluation failed");
      const data = (await res.json()) as EvalResponse;
      setEvalData(data);
    } catch {
      setStatusMsg("Evaluation failed. Check API response.");
    } finally {
      setEvaluating(false);
    }
  }

  async function handleExportXlsx() {
    setDownloading(true);
    setStatusMsg(null);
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
      setStatusMsg("Excel workpaper exported.");
    } catch {
      setStatusMsg("Export failed.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 space-y-8">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
            Zero-PII Demo • U.S. Treasury FX + ExcelJS
          </span>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Expat Tax Compliance Workpaper
          </h1>
          <p className="text-sm text-slate-600">
            Client <span className="font-mono font-medium">{profile.clientCode}</span> • Tax Year{" "}
            <span className="font-mono font-medium">{profile.taxYear}</span> • Filing Status:{" "}
            <span className="font-medium">{profile.filingStatus}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleEvaluate}
            disabled={evaluating}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            {evaluating ? "Evaluating..." : "Run Compliance Evaluation"}
          </button>
          <button
            onClick={handleExportXlsx}
            disabled={downloading}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-slate-800 disabled:opacity-50"
          >
            {downloading ? "Generating .xlsx..." : "Export Workpaper (.xlsx)"}
          </button>
        </div>
      </header>

      {statusMsg && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          {statusMsg}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase text-slate-500">Accounts Loaded</p>
          <p className="mt-1 text-2xl font-semibold font-mono">{accounts.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase text-slate-500">Aggregate Peak (USD)</p>
          <p className="mt-1 text-2xl font-semibold font-mono">
            {evalData ? `$${evalData.fbar.aggregatePeakBalanceUsd.toLocaleString()}` : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase text-slate-500">FBAR (FinCEN 114)</p>
          <p className="mt-1 text-2xl font-semibold">
            {evalData ? (evalData.fbar.fbarRequired ? "REQUIRED" : "NOT REQ") : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase text-slate-500">FATCA (Form 8938)</p>
          <p className="mt-1 text-2xl font-semibold">
            {evalData ? (evalData.fatca.form8938Required ? "REQUIRED" : "NOT REQ") : "—"}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Import Foreign Accounts (CSV)</h2>
            <p className="text-xs text-slate-500">
              Client-side formula injection neutralization & account masking (max 1 MB).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={loadSampleCsv}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Load Sample CSV
            </button>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              className="text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-800 hover:file:bg-slate-200"
            />
          </div>
        </div>

        {csvErrors.length > 0 && (
          <ul className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 space-y-1">
            {csvErrors.map((err, i) => (
              <li key={`${err.row}-${i}`}>
                Row {err.row}: {err.message}
              </li>
            ))}
          </ul>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-4">Bank</th>
                <th className="py-2.5 pr-4">Country</th>
                <th className="py-2.5 pr-4">Account</th>
                <th className="py-2.5 pr-4">Currency</th>
                <th className="py-2.5 pr-4 text-right">Max Local</th>
                <th className="py-2.5 text-right">Year-End Local</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => (
                <tr key={acc.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{acc.bankName}</td>
                  <td className="py-2.5 pr-4 text-slate-600">{acc.country}</td>
                  <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">
                    {acc.accountNumberMasked}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs">{acc.currency}</td>
                  <td className="py-2.5 pr-4 text-right font-mono">
                    {acc.maxBalanceLocal.toLocaleString()}
                  </td>
                  <td className="py-2.5 text-right font-mono">
                    {acc.yearEndBalanceLocal.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {evalData && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Streamlined Offshore Schedule (3-Yr 1040 / 6-Yr FBAR)
              </h2>
              <p className="text-xs text-slate-500">{evalData.fatca.reason}</p>
            </div>
            <span className="inline-flex w-fit rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white">
              SFOP Eligible: {evalData.streamlined.eligibleForSfop ? "YES" : "NO"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Year</th>
                  <th className="py-2.5 pr-4">1040 (3-Yr)</th>
                  <th className="py-2.5 pr-4">FBAR (6-Yr)</th>
                  <th className="py-2.5 pr-4 text-right">Peak USD</th>
                  <th className="py-2.5 pr-4">FBAR</th>
                  <th className="py-2.5 pr-4">8938</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {evalData.streamlined.schedule.map((row) => (
                  <tr key={row.taxYear} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 pr-4 font-mono">{row.taxYear}</td>
                    <td className="py-2.5 pr-4">{row.form1040InScope ? "Yes" : "No"}</td>
                    <td className="py-2.5 pr-4">{row.fbarInScope ? "Yes" : "No"}</td>
                    <td className="py-2.5 pr-4 text-right font-mono">
                      ${row.aggregatePeakBalanceUsd.toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4">{row.fbarRequired ? "REQ" : "—"}</td>
                    <td className="py-2.5 pr-4">{row.form8938Required ? "REQ" : "—"}</td>
                    <td className="py-2.5 font-mono text-xs">{row.status}</td>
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
