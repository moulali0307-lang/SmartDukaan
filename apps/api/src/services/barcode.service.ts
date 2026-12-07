import { prisma } from "../lib/prisma.js";
import {
  generateInternalBarcode,
} from "../utils/barcode.js";

const MAX_ATTEMPTS = 10;

export async function generateAvailableBarcode(
  storeId: string
): Promise<string> {
  if (!storeId) {
    throw new Error("STORE_ID_REQUIRED");
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const barcode = generateInternalBarcode();

    const existingProduct = await prisma.product.findFirst({
      where: {
        storeId,
        barcode,
      },
      select: {
        id: true,
      },
    });

    if (existingProduct) {
      continue;
    }

    const existingRequest =
      await prisma.productRegistrationRequest.findFirst({
        where: {
          storeId,
          barcode,
          status: "PENDING",
        },
        select: {
          id: true,
        },
      });

    if (!existingRequest) {
      return barcode;
    }
  }

  throw new Error("BARCODE_GENERATION_FAILED");
}