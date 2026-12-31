import { z } from "zod";

export const FilingStatusSchema = z.enum(["SINGLE", "MFJ", "MFS", "HOH"]);
export type FilingStatus = z.infer<typeof FilingStatusSchema>;

export const OwnershipTypeSchema = z.enum([
  "SOLE",
  "JOINT_US_SPOUSE",
  "JOINT_NRA_SPOUSE",
  "SIGNATURE_ONLY",
]);
export type OwnershipType = z.infer<typeof OwnershipTypeSchema>;

export const ForeignAccountSchema = z.object({
  id: z.string().min(1),
  taxYear: z.number().int().min(2015).max(2030),
  bankName: z.string().min(1).max(120),
  country: z.string().min(2).max(80),
  accountNumberMasked: z.string().min(4).max(32),
  accountType: z.enum(["CHECKING", "SAVINGS", "BROKERAGE", "PENSION", "OTHER"]),
  ownership: OwnershipTypeSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  maxBalanceLocal: z.number().nonnegative(),
  yearEndBalanceLocal: z.number().nonnegative(),
});
export type ForeignAccount = z.infer<typeof ForeignAccountSchema>;

export const ClientProfileSchema = z.object({
  clientCode: z.string().min(1).max(40),
  taxYear: z.number().int().min(2015).max(2030),
  filingStatus: FilingStatusSchema,
  residesAbroad: z.boolean(),
  meetsAbroadTest: z.boolean(),
  nonWillfulDeclaration: z.boolean(),
  threeYear1040Filed: z.boolean(),
  sixYearFbarFiled: z.boolean(),
});
export type ClientProfile = z.infer<typeof ClientProfileSchema>;

export function maskAccountNumber(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, "");
  if (cleaned.length <= 4) return `****${cleaned}`;
  return `****${cleaned.slice(-4)}`;
}
