import { z } from "zod";
import {
  ForeignAccount,
  ForeignAccountSchema,
  maskAccountNumber,
  OwnershipTypeSchema,
} from "@/lib/validation/schemas";

export const MAX_CSV_BYTES = 1_000_000;
export const MAX_CSV_ROWS = 500;

export interface CsvParseError {
  row: number;
  message: string;
}

export interface CsvParseResult {
  accounts: ForeignAccount[];
  errors: CsvParseError[];
}

const RawCsvRowSchema = z.object({
  taxYear: z.coerce.number().int().min(2015).max(2030),
  bankName: z.string().trim().min(1).max(120),
  country: z.string().trim().min(2).max(80),
  accountNumber: z.string().trim().min(4).max(40),
  accountType: z.enum(["CHECKING", "SAVINGS", "BROKERAGE", "PENSION", "OTHER"]),
  ownership: OwnershipTypeSchema,
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  maxBalanceLocal: z.coerce.number().finite().nonnegative(),
  yearEndBalanceLocal: z.coerce.number().finite().nonnegative(),
});

function sanitizeSpreadsheetCell(value: string): string {
  const trimmed = value.trim();
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return neutralized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function splitCsvLine(line: string, delimiter: "," | ";"): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

function detectDelimiter(headerLine: string): "," | ";" {
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semicolons = (headerLine.match(/;/g) ?? []).length;
  return semicolons > commas ? ";" : ",";
}

export function parseForeignAccountsCsv(
  csvText: string,
  defaultTaxYear = 2025
): CsvParseResult {
  const byteLength = new TextEncoder().encode(csvText).length;
  if (byteLength > MAX_CSV_BYTES) {
    return {
      accounts: [],
      errors: [{ row: 0, message: "CSV exceeds maximum allowed size (1 MB)." }],
    };
  }

  const normalized = csvText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      accounts: [],
      errors: [
        {
          row: 0,
          message: "CSV must include a header row and at least one data row.",
        },
      ],
    };
  }

  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map((h) =>
    h.trim().toLowerCase().replace(/[^a-z0-9_]/g, "")
  );

  const requiredColumns = [
    "bank_name",
    "country",
    "account_number",
    "account_type",
    "ownership",
    "currency",
    "max_balance_local",
    "year_end_balance_local",
  ];

  const missing = requiredColumns.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    return {
      accounts: [],
      errors: [
        {
          row: 1,
          message: `Missing required CSV columns: ${missing.join(", ")}.`,
        },
      ],
    };
  }

  const dataLines = lines.slice(1);
  if (dataLines.length > MAX_CSV_ROWS) {
    return {
      accounts: [],
      errors: [
        {
          row: 0,
          message: `CSV exceeds maximum row limit (${MAX_CSV_ROWS}).`,
        },
      ],
    };
  }

  const colIndex = (name: string) => headers.indexOf(name);
  const accounts: ForeignAccount[] = [];
  const errors: CsvParseError[] = [];

  dataLines.forEach((line, idx) => {
    const rowNumber = idx + 2;
    const cells = splitCsvLine(line, delimiter);

    const rawTaxYear =
      colIndex("tax_year") >= 0 ? cells[colIndex("tax_year")] : String(defaultTaxYear);

    const candidate = {
      taxYear: rawTaxYear || String(defaultTaxYear),
      bankName: sanitizeSpreadsheetCell(cells[colIndex("bank_name")] ?? ""),
      country: sanitizeSpreadsheetCell(cells[colIndex("country")] ?? ""),
      accountNumber: sanitizeSpreadsheetCell(cells[colIndex("account_number")] ?? ""),
      accountType: (cells[colIndex("account_type")] ?? "").trim().toUpperCase(),
      ownership: (cells[colIndex("ownership")] ?? "").trim().toUpperCase(),
      currency: (cells[colIndex("currency")] ?? "").trim().toUpperCase(),
      maxBalanceLocal: (cells[colIndex("max_balance_local")] ?? "").trim(),
      yearEndBalanceLocal: (cells[colIndex("year_end_balance_local")] ?? "").trim(),
    };

    const parsedRow = RawCsvRowSchema.safeParse(candidate);
    if (!parsedRow.success) {
      const firstIssue = parsedRow.error.issues[0];
      errors.push({
        row: rowNumber,
        message: `${firstIssue?.path.join(".") || "row"}: ${firstIssue?.message || "Invalid value"}`,
      });
      return;
    }

    const accountCandidate: ForeignAccount = {
      id: `csv-${rowNumber}-${parsedRow.data.currency}`,
      taxYear: parsedRow.data.taxYear,
      bankName: parsedRow.data.bankName,
      country: parsedRow.data.country,
      accountNumberMasked: maskAccountNumber(parsedRow.data.accountNumber),
      accountType: parsedRow.data.accountType,
      ownership: parsedRow.data.ownership,
      currency: parsedRow.data.currency,
      maxBalanceLocal: parsedRow.data.maxBalanceLocal,
      yearEndBalanceLocal: parsedRow.data.yearEndBalanceLocal,
    };

    const finalCheck = ForeignAccountSchema.safeParse(accountCandidate);
    if (!finalCheck.success) {
      errors.push({
        row: rowNumber,
        message: "Failed final account schema validation.",
      });
      return;
    }

    accounts.push(finalCheck.data);
  });

  return { accounts, errors };
}
