
import { z } from "zod";

export const registerSchema = z.object({
  countryCode: z.string().trim().toUpperCase()
    .regex(/^[A-Z]{2}$/),

  planCode: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9_]{2,40}$/),

  billingCycle: z.enum(["MONTHLY", "YEARLY"]),

  storeName: z
    .string()
    .trim()
    .min(2, "Store name must contain at least 2 characters")
    .max(100, "Store name cannot exceed 100 characters"),

  ownerName: z
    .string()
    .trim()
    .min(2, "Owner name must contain at least 2 characters")
    .max(100, "Owner name cannot exceed 100 characters"),

  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(254)
    .transform((value) => value.toLowerCase()),

  password: z
    .string()
    .min(8, "Password must contain at least 8 characters")
    .max(72, "Password cannot exceed 72 characters"),

  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{7,15}$/, "Enter a valid phone number")
    .optional(),
});

export const loginSchema = z.object({
  storeSlug: z
    .string()
    .trim()
    .min(2, "Store identifier is required")
    .max(60, "Invalid store identifier")
    .transform((value) => value.toLowerCase()),

  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(254)
    .transform((value) => value.toLowerCase()),

  password: z
    .string()
    .min(1, "Password is required")
    .max(72, "Invalid credentials"),
});

export const forgotPasswordSchema = z.object({
  storeSlug: z.string().trim().min(2).max(60)
    .transform((value) => value.toLowerCase()),

  email: z.string().trim().email().max(254)
    .transform((value) => value.toLowerCase()),
});

export const resetPasswordSchema = z.object({
  storeSlug: z.string().trim().min(2).max(60)
    .transform((value) => value.toLowerCase()),

  email: z.string().trim().email().max(254)
    .transform((value) => value.toLowerCase()),

  otp: z.string().regex(/^[0-9]{6}$/, "Enter a valid 6-digit OTP"),

  newPassword: z.string()
    .min(8, "Password must contain at least 8 characters")
    .max(72, "Password cannot exceed 72 characters"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
