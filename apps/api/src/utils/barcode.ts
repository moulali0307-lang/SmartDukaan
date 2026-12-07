import { randomBytes } from "node:crypto";

export function generateInternalBarcode(): string {
  const code = randomBytes(8)
    .toString("hex")
    .toUpperCase();

  return `SD-${code}`;
}

export function isInternalBarcode(
  barcode: string
): boolean {
  return /^SD-[A-F0-9]{16}$/.test(barcode);
}