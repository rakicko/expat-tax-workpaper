"use client";

import { useMemo, useState } from "react";
import { buildCsvDryRun, type CsvDryRunReport } from "@/lib/csv-dry-run";
import { summarizeWorkpaperHealth } from "@/lib/workpaper-audit";
import { buildAnonymizedCpaSummary } from "@/lib/cpa-summary";
import { parseSmartAccountsCsv } from "@/lib/csv/smart-import";
import type { FxExportAudit } from "@/lib/fx/rate-audit";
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
  fxSource?: string;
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

const DEFAULT_PROFILE: ClientProfile = {
  clientCode: "EXP-2025-001",
  taxYear: 2025,
  filingStatus: "SINGLE",
  residesAbroad: true,
  meetsAbroadTest: true,
  nonWillfulDeclaration: true,
  threeYear1040Filed: false,
  sixYearFbarFiled: false,
};

const DEFAULT_ACCOUNTS: ForeignAccount[] = [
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
  const [copiedCpaSummary, setCopiedCpaSummary] = useState(false);
const [csvImportWarnings, setCsvImportWarnings] = useState<string[]>([]);
const [csvImportError, setCsvImportError] = useState<string | null>(null);
const [csvDryRunReport, setCsvDryRunReport] = useState<CsvDryRunReport | null>(null);
const [fxAuditWarning, setFxAuditWarning] = useState<FxExportAudit | null>(null);
const [isExporting, setIsExporting] = useState(false);
const [exportError, setExportError] = useState<string | null>(null);
const [profile, setProfile] = useState<ClientProfile>(DEFAULT_PROFILE);
  const [accounts, setAccounts] = useState<ForeignAccount[]>(DEFAULT_ACCOUNTS);
  const [csvErrors, setCsvErrors] = useState<CsvParseError[]>([]);
  const [evalData, setEvalData] = useState<EvalResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Quick-add form state
  const [bankName, setBankName] = useState("");
  const [country, setCountry] = useState("Serbia");
  const [rawAccount, setRawAccount] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [maxLocal, setMaxLocal] = useState("25000");
  const [yearEndLocal, setYearEndLocal] = useState("18000");

  const currencies = useMemo(
    () => Array.from(new Set(accounts.map((a) => a.currency))),
    [accounts]
  );

  async function processCsvText(text: string, label: string) {
    const result = parseForeignAccountsCsv(text, profile.taxYear);
    setCsvErrors(result.errors);
    if (result.accounts.length > 0) {
      setAccounts(result.accounts);
      setEvalData(null);
      setToast({
        kind: "ok",
        text: `Loaded ${result.accounts.length} accounts from ${label}.`,
      });
    } else if (result.errors.length > 0) {
      setToast({ kind: "err", text: "CSV contained validation errors." });
    }
  }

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
    await processCsvText(await file.text(), file.name);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvErrors([{ row: 0, message: "Only .csv files are accepted." }]);
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setCsvErrors([{ row: 0, message: "File exceeds 1 MB limit." }]);
      return;
    }
    await processCsvText(await file.text(), file.name);
  }

  async function loadSampleCsv() {
    setToast(null);
    const res = await fetch("/sample-expat-accounts.csv");
    if (!res.ok) {
      setToast({ kind: "err", text: "Could not load sample CSV." });
      return;
    }
    await processCsvText(await res.text(), "sample-expat-accounts.csv");
  }

  function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!bankName.trim()) {
      setToast({ kind: "err", text: "Enter a bank name." });
      return;
    }
    const maxVal = Number(maxLocal);
    const endVal = Number(yearEndLocal);
    if (Number.isNaN(maxVal) || Number.isNaN(endVal) || maxVal < 0 || endVal < 0) {
      setToast({ kind: "err", text: "Balances must be valid non-negative numbers." });
      return;
    }

    const newAcc: ForeignAccount = {
      id: `acc-${Date.now()}`,
      taxYear: profile.taxYear,
      bankName: bankName.trim(),
      country: country.trim() || "Unknown",
      accountNumberMasked: maskAccountNumber(rawAccount.trim() || "0000"),
      accountType: "CHECKING",
      ownership: "SOLE",
      currency: currency.trim().toUpperCase() || "USD",
      maxBalanceLocal: maxVal,
      yearEndBalanceLocal: endVal,
    };

    setAccounts((prev) => [...prev, newAcc]);
    setEvalData(null);
    setBankName("");
    setRawAccount("");
    setToast({ kind: "ok", text: `Added ${newAcc.bankName} (${newAcc.currency}).` });
  }

  function removeAccount(id: string) {
    setAccounts((prev) => prev.filter((a) => a.id !== id));
    setEvalData(null);
  }

  function resetDemo() {
    setProfile(DEFAULT_PROFILE);
    setAccounts(DEFAULT_ACCOUNTS);
    setCsvErrors([]);
    setEvalData(null);
    setToast({ kind: "ok", text: "Reset workspace to default demo state." });
  }

  async function handleEvaluate() {
    setEvaluating(true);
    setToast(null);
    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, accounts }),
      });
      if (!res.ok) throw new Error("Evaluation failed");
      const data = (await res.json()) as EvalResponse;
      setEvalData(data);
      setToast({ kind: "ok", text: "Compliance evaluation complete." });
    } catch {
      setToast({ kind: "err", text: "Evaluation failed. Check API response." });
    } finally {
      setEvaluating(false);
    }
  }

  async function handleExportXlsx() {
    setDownloading(true);
    setToast(null);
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
      setToast({ kind: "ok", text: "Audit-ready Excel workpaper downloaded." });
    } catch {
      setToast({ kind: "err", text: "Export failed." });
    } finally {
      setDownloading(false);
    }
  }

  async function copySummaryBrief() {
    if (!evalData) return;
    const text = [
      `1040 Abroad — Expat Tax Workpaper (${profile.clientCode}, TY ${profile.taxYear})`,
      `Accounts: ${accounts.length} | Currencies: ${currencies.join(", ")}`,
      `Aggregate Peak USD: $${evalData.fbar.aggregatePeakBalanceUsd.toLocaleString()}`,
      `FBAR (FinCEN 114): ${evalData.fbar.fbarRequired ? "REQUIRED" : "NOT REQUIRED"}`,
      `FATCA (Form 8938): ${evalData.fatca.form8938Required ? "REQUIRED" : "NOT REQUIRED"}`,
      `SFOP Eligible: ${evalData.streamlined.eligibleForSfop ? "YES" : "NO"}`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setToast({ kind: "ok", text: "Executive summary copied to clipboard." });
  }

  const fbarRatio = evalData
    ? Math.min(100, (evalData.fbar.aggregatePeakBalanceUsd / 10_000) * 100)
    : 0;

  
  async function handleExportWorkpaper(confirmFallback = false) {
    setIsExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/export-workpaper", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(confirmFallback ? { "x-confirm-fx-fallback": "true" } : {}),
        },
        body: JSON.stringify({ profile, accounts }),
      });

      if (res.status === 409) {
        const data = await res.json().catch(() => null);
        if (data?.audit) {
          setFxAuditWarning(data.audit as FxExportAudit);
          return;
        }
      }

      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `workpaper_${profile.clientCode || "EXPORT"}_${profile.taxYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFxAuditWarning(null);    } catch (err) {
      const msg = err instanceof Error ? err.message : "Greška pri izvozu workpaper fajla.";
      setExportError(msg);
    } finally {
      setIsExporting(false);
    }
  }

  
  function handleSmartCsvTextImport(csvText: string) {
    setCsvImportError(null);
    try {
      if (typeof csvText !== "string" || !csvText.trim()) {
        throw new Error("CSV fajl je prazan ili nečitljiv.");
      }
      const report = parseSmartAccountsCsv(csvText);
      setCsvImportWarnings(report.warnings);
      const dryRun = buildCsvDryRun(accounts, report.rows, profile.taxYear);
      setCsvDryRunReport(dryRun);
      if (dryRun.newRows.length === 0 && dryRun.mergedCount === 0) {
        setCsvImportError("Nijedan validan račun nije pronađen ili su svi redovi zaključani.");
        return;
      }
      setAccounts(dryRun.mergedAccounts);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Greška pri uvozu CSV fajla.";
      setCsvImportError(msg);
    }
  }

  
  async function handleCopyAnonymizedCpaSummary() {
    const list = Array.isArray(accounts) ? accounts : [];
    const text = buildAnonymizedCpaSummary({
      taxYear: profile.taxYear,
      accounts: list,
      ...(fxAuditWarning?.summaryMessage ? { fxAuditSummaryMessage: fxAuditWarning.summaryMessage } : {}),
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }

    setCopiedCpaSummary(true);
    window.setTimeout(() => setCopiedCpaSummary(false), 2500);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
              1040
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight">
                  Expat Tax Compliance Workpaper
                </h1>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-600/20">
                  Zero-PII
                </span>
              </div>
              <p className="text-xs text-slate-500">
                FBAR • FATCA • Streamlined Offshore (SFOP) • U.S. Treasury FX + ExcelJS
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={resetDemo}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleEvaluate}
              disabled={evaluating || accounts.length === 0}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 shadow-xs hover:bg-slate-50 disabled:opacity-50"
            >
              {evaluating ? "Evaluating..." : "Run Evaluation"}
            </button>
            <button
              type="button"
              onClick={handleExportXlsx}
              disabled={downloading || accounts.length === 0}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50"
            >
              {downloading ? "Exporting..." : "Export Workpaper (.xlsx)"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">

      {(() => {
        const h = summarizeWorkpaperHealth(accounts, fxAuditWarning?.blockingCurrencies ?? []);
        return (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Audit status:</span>
            <span>Ukupno: <b>{h.total}</b></span>
            <span>Verifikovano: <b>{h.verified}</b></span>
            <span>Fallback: <b>{h.fallback}</b></span>
            <span>Zaključano: <b>{h.locked}</b></span>
            <span className={h.readyForExport ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
              {h.readyForExport ? "Spreman za export" : "Zahteva proveru"}
            </span>
          </div>
        );
      })()}


      <div className="mb-4 flex items-center gap-2">
        <button
          type="button"
          onClick={handleCopyAnonymizedCpaSummary}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
        >
          {copiedCpaSummary ? "Kopirano (bez PII)" : "Kopiraj CPA sažetak"}
        </button>
      </div>


      
      {csvImportError && (
        <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-semibold">Greška pri CSV uvozu</div>
              <p className="mt-1 text-xs">{csvImportError}</p>
            </div>
            <button
              type="button"
              onClick={() => setCsvImportError(null)}
              className="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-rose-900 hover:bg-rose-100"
            >
              Zatvori
            </button>
          </div>
        </div>
      )}

{csvImportWarnings.length > 0 && (
        <div className="mb-4 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-semibold">CSV uvoz — napomene</div>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {csvImportWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setCsvImportWarnings([])}
              className="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-sky-900 hover:bg-sky-100"
            >
              Zatvori
            </button>
          </div>
        </div>
      )}

      {csvDryRunReport && (
        <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-semibold">Dry-run CSV izveštaj</div>
              <div className="mt-1">
                Parsirano: <b>{csvDryRunReport.totalParsed}</b> · Novih: <b>{csvDryRunReport.newRows.length}</b> · Spojenih: <b>{csvDryRunReport.mergedCount}</b> · Preskočenih: <b>{csvDryRunReport.skippedCount}</b>
              </div>
              {csvDryRunReport.reasons.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {csvDryRunReport.reasons.slice(0, 5).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCsvDryRunReport(null)}
              className="shrink-0 rounded px-2 py-0.5 font-medium text-emerald-900 hover:bg-emerald-100"
            >
              Zatvori
            </button>
          </div>
        </div>
      )}



      
      {exportError && (
        <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-semibold">Greška pri izvozu (.xlsx)</div>
              <p className="mt-1 text-xs">{exportError}</p>
            </div>
            <button
              type="button"
              onClick={() => setExportError(null)}
              className="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-rose-900 hover:bg-rose-100"
            >
              Zatvori
            </button>
          </div>
        </div>
      )}

{fxAuditWarning && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="font-semibold">FX upozorenje pre izvoza</div>
          <p className="mt-1">{fxAuditWarning.summaryMessage}</p>
          {fxAuditWarning.blockingCurrencies?.length > 0 && (
            <p className="mt-1 text-xs">
              Rizične valute: {fxAuditWarning.blockingCurrencies.join(", ")}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExportWorkpaper(true)}
              className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-50"
            >
              Potvrdi i preuzmi .xlsx
            </button>
            <button
              type="button"
              onClick={() => setFxAuditWarning(null)}
              className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-medium hover:bg-amber-100"
            >
              Otkaži
            </button>
          </div>
        </div>
      )}

        {toast && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
              toast.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs font-semibold opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Accounts / Currencies
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold">{accounts.length}</p>
            <p className="mt-1 text-xs text-slate-500">
              {currencies.length ? currencies.join(", ") : "None"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Aggregate Peak (USD)
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold">
              {evalData
                ? `$${evalData.fbar.aggregatePeakBalanceUsd.toLocaleString()}`
                : "—"}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-slate-900 transition-all"
                style={{ width: `${fbarRatio}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              FBAR (FinCEN 114)
            </p>
            <div className="mt-2 flex items-center gap-2">
              <span
                className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                  !evalData
                    ? "bg-slate-100 text-slate-500"
                    : evalData.fbar.fbarRequired
                    ? "bg-amber-100 text-amber-900"
                    : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {!evalData ? "PENDING" : evalData.fbar.fbarRequired ? "REQUIRED" : "NOT REQ"}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">$10,000 aggregate peak threshold</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              FATCA (Form 8938)
            </p>
            <div className="mt-2 flex items-center gap-2">
              <span
                className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                  !evalData
                    ? "bg-slate-100 text-slate-500"
                    : evalData.fatca.form8938Required
                    ? "bg-rose-100 text-rose-900"
                    : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {!evalData
                  ? "PENDING"
                  : evalData.fatca.form8938Required
                  ? "REQUIRED"
                  : "NOT REQ"}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {evalData
                ? `Threshold: $${evalData.fatca.thresholds.yearEndUsd.toLocaleString()}`
                : "Expat residency adjusted"}
            </p>
          </div>
        </section>

        {/* Client Profile + CSV Dropzone */}
        <section className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-1 space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Client Profile (Zero-PII)
            </h2>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-slate-500">Client Code</span>
                <input
                  value={profile.clientCode}
                  onChange={(e) => setProfile({ ...profile, clientCode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">Tax Year</span>
                <input
                  type="number"
                  value={profile.taxYear}
                  onChange={(e) =>
                    setProfile({ ...profile, taxYear: Number(e.target.value) || 2025 })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="text-xs text-slate-500">Filing Status</span>
                <select
                  value={profile.filingStatus}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      filingStatus: e.target.value as ClientProfile["filingStatus"],
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="SINGLE">SINGLE</option>
                  <option value="MARRIED_FILING_JOINTLY">MARRIED_FILING_JOINTLY</option>
                  <option value="MARRIED_FILING_SEPARATELY">MARRIED_FILING_SEPARATELY</option>
                </select>
              </label>
            </div>

            <div className="space-y-2 pt-1 text-xs text-slate-700">
              {[
                ["residesAbroad", "Resides abroad (foreign tax home)"],
                ["meetsAbroadTest", "Meets 330-day / bona fide abroad test"],
                ["nonWillfulDeclaration", "Non-willful conduct certification"],
                ["threeYear1040Filed", "3-year Form 1040 already filed"],
                ["sixYearFbarFiled", "6-year FBAR already filed"],
              ].map(([key, label]) => (
                <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(profile[key as keyof ClientProfile])}
                    onChange={(e) =>
                      setProfile({ ...profile, [key]: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-slate-900"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Foreign Accounts Ledger</h2>
                <p className="text-xs text-slate-500">
                  Import CSV, drag-and-drop, or add an account manually. Account numbers are masked.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadSampleCsv}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                >
                  Load Sample CSV
                </button>
                <label className="cursor-pointer rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
                  Upload CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed p-4 text-center text-xs transition ${
                isDragging
                  ? "border-slate-900 bg-slate-50 text-slate-900"
                  : "border-slate-200 text-slate-500"
              }`}
            >
              Drag & drop a <span className="font-mono">.csv</span> statement file here (max 1 MB,
              formula-injection guarded).
            </div>

            {csvErrors.length > 0 && (
              <ul className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {csvErrors.map((err, i) => (
                  <li key={`${err.row}-${i}`}>
                    Row {err.row}: {err.message}
                  </li>
                ))}
              </ul>
            )}

            {/* Quick Add Account */}
            <form
              onSubmit={handleAddAccount}
              className="grid gap-2 sm:grid-cols-6 rounded-xl bg-slate-50 p-3 border border-slate-200/70"
            >
              <input
                placeholder="Bank name"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="Country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="CCY"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
              <input
                placeholder="Max local"
                value={maxLocal}
                onChange={(e) => setMaxLocal(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                + Add
              </button>
              <input
                placeholder="Account / IBAN (masked)"
                value={rawAccount}
                onChange={(e) => setRawAccount(e.target.value)}
                className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
              <input
                placeholder="Year-end local"
                value={yearEndLocal}
                onChange={(e) => setYearEndLocal(e.target.value)}
                className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </form>

            {/* Accounts Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-4">Bank</th>
                    <th className="py-2.5 pr-4">Country</th>
                    <th className="py-2.5 pr-4">Account</th>
                    <th className="py-2.5 pr-4">CCY</th>
                    <th className="py-2.5 pr-4 text-right">Max Local</th>
                    <th className="py-2.5 pr-4 text-right">Year-End</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((acc) => (
                    <tr key={acc.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 pr-4 font-medium">{acc.bankName}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{acc.country}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">
                        {acc.accountNumberMasked}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{acc.currency}</td>
                      <td className="py-2.5 pr-4 text-right font-mono">
                        {acc.maxBalanceLocal.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono">
                        {acc.yearEndBalanceLocal.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => removeAccount(acc.id)}
                          className="text-xs font-medium text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Streamlined Offshore Schedule */}
        {evalData && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  Streamlined Offshore Schedule (3-Yr 1040 / 6-Yr FBAR)
                </h2>
                <p className="text-xs text-slate-500">{evalData.fatca.reason}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copySummaryBrief}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Copy Brief
                </button>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    evalData.streamlined.eligibleForSfop
                      ? "bg-emerald-900 text-white"
                      : "bg-slate-200 text-slate-800"
                  }`}
                >
                  SFOP Eligible: {evalData.streamlined.eligibleForSfop ? "YES" : "NO"}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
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
                      <td className="py-2.5 pr-4 font-mono text-xs">
                        {row.fbarRequired ? "REQ" : "—"}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs">
                        {row.form8938Required ? "REQ" : "—"}
                      </td>
                      <td className="py-2.5 font-mono text-xs text-slate-600">{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>
            Portfolio demo for 1040 Abroad • Synthetic/masked data only • Not tax or legal advice.
          </span>
          <span>U.S. Treasury FX with automatic fallback snapshot</span>
        </footer>
      </main>
    </div>
  );
}
