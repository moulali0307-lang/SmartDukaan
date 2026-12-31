
import { z } from "zod";
import { isValidMerchantUpiVpa } from "./merchantPayments.validator.js";

const optionalPhone = z.string().trim().refine(
  (value) => value === "" || /^[0-9]{10}$/.test(value),
  "Enter a valid 10-digit phone number"
).nullable().optional();

const optionalEmail = z.string().trim().refine(
  (value) => value === "" || z.string().email().safeParse(value).success,
  "Enter a valid email address"
).transform((value) => value.toLowerCase()).nullable().optional();

export const updateSettingsSchema = z.object({
  storeName: z.string().trim().min(2).max(100).optional(),
  ownerName: z.string().trim().min(2).max(100).optional(),
  phone: optionalPhone,
  email: optionalEmail,
  address: z.string().trim().max(500).nullable().optional(),
  gstin: z.string().trim().max(15).nullable().optional(),
  country: z.string().trim().min(2).max(100).optional(),
  currency: z.string().trim().length(3).optional(),

  invoicePrefix: z.string().trim().min(1).max(10).optional(),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  invoiceFooter: z.string().max(500).nullable().optional(),

  paymentCash: z.boolean().optional(),
  paymentUPI: z.boolean().optional(),
  paymentCard: z.boolean().optional(),

  lowStock: z.boolean().optional(),
  salesAlerts: z.boolean().optional(),
  expiryAlerts: z.boolean().optional(),
  paymentReminders: z.boolean().optional(),
  autoBackup: z.boolean().optional(),

  language: z.enum(["English", "Telugu", "Hindi"]).optional(),
  dateFormat: z.enum([
    "DD/MM/YYYY",
    "MM/DD/YYYY",
    "YYYY-MM-DD",
  ]).optional(),

  theme: z.enum(["Light", "Dark", "System"]).optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one setting must be provided" }
);

export const merchantUpiSettingsSchema = z.object({
  upiVpa: z.string().trim().toLowerCase().max(100).refine(
    value => value === "" || isValidMerchantUpiVpa(value),
    "Enter a valid merchant UPI ID"
  )
}).strict();

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
