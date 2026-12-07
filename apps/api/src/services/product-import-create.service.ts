import { createHash } from "node:crypto";

import { prisma } from "../lib/prisma.js";

import type {
  ProductImportCreateInput
} from "../validators/product-import-create.validator.js";

export class ProductImportError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ProductImportError";
  }
}

async function executeProductImportTransaction(
  storeId: string,
  userId: string,
  input: ProductImportCreateInput
) {
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({
      acknowledgeWarnings: input.acknowledgeWarnings,
      rows: input.rows,
    }))
    .digest("hex");

  return prisma.$transaction(
    async tx => {
      const owner = await tx.user.findFirst({
        where: {
          id: userId,
          storeId,
          role: "OWNER",
          isActive: true,
          store: {
            status: "ACTIVE",
          },
        },
        select: {
          id: true,
        },
      });

      if (!owner) {
        throw new ProductImportError(
          "Owner authorization required.",
          403
        );
      }

      const previous =
        await tx.productImportBatch.findUnique({
          where: {
            storeId_requestId: {
              storeId,
              requestId: input.requestId,
            },
          },
        });

      if (previous) {
        if (
          previous.payloadHash !== payloadHash ||
          previous.userId !== userId
        ) {
          throw new ProductImportError(
            "Import request ID conflict.",
            409
          );
        }

        return {
          replayed: true,
          batchId: previous.id,
          result: previous.result,
        };
      }

      const categoryIds = [
        ...new Set(
          input.rows.flatMap(row =>
            row.categoryId ? [row.categoryId] : []
          )
        ),
      ];

      const categories = await tx.category.findMany({
        where: {
          storeId,
          id: { in: categoryIds },
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      const validCategories = new Set(
        categories.map(category => category.id)
      );

      const skus = input.rows.flatMap(row =>
        row.sku ? [row.sku] : []
      );

      const barcodes = input.rows.map(
        row => row.barcode
      );

      const existingProducts =
        await tx.product.findMany({
          where: {
            storeId,
            OR: [
              { sku: { in: skus } },
              { barcode: { in: barcodes } },
            ],
          },
          select: {
            sku: true,
            barcode: true,
          },
        });

      const pendingRequests =
        await tx.productRegistrationRequest.findMany({
          where: {
            storeId,
            status: "PENDING",
            barcode: { in: barcodes },
          },
          select: {
            barcode: true,
          },
        });

      const existingSkus = new Set(
        existingProducts.map(product => product.sku)
      );

      const existingBarcodes = new Set([
        ...existingProducts.map(product => product.barcode),
        ...pendingRequests.map(request => request.barcode),
      ]);

      for (const row of input.rows) {
        if (
          row.categoryId &&
          !validCategories.has(row.categoryId)
        ) {
          throw new ProductImportError(
            `Row ${row.rowNumber}: Category unavailable.`,
            409
          );
        }

        if (
          row.sku &&
          existingSkus.has(row.sku)
        ) {
          throw new ProductImportError(
            `Row ${row.rowNumber}: SKU already exists.`,
            409
          );
        }

        if (existingBarcodes.has(row.barcode)) {
          throw new ProductImportError(
            `Row ${row.rowNumber}: Barcode unavailable.`,
            409
          );
        }
      }

      const importedProducts: {
        rowNumber: number;
        productId: string;
        name: string;
        barcode: string;
      }[] = [];

      for (const row of input.rows) {
        const product = await tx.product.create({
          data: {
            storeId,
            categoryId: row.categoryId,
            name: row.name,
            sku: row.sku,
            barcode: row.barcode,
            description: row.description,
            purchasePrice: row.purchasePrice,
            sellingPrice: row.sellingPrice,
            stock: row.stock,
            minStock: row.minStock,
            unit: row.unit,
            isActive: true,
          },
          select: {
            id: true,
            name: true,
          },
        });

        if (Number(row.stock) > 0) {
          await tx.stockMovement.create({
            data: {
              storeId,
              productId: product.id,
              userId,
              type: "OPENING",
              quantity: row.stock,
              previousStock: "0",
              newStock: row.stock,
              reason: "Excel product import",
              reference: input.requestId,
            },
          });
        }

        importedProducts.push({
          rowNumber: row.rowNumber,
          productId: product.id,
          name: product.name,
          barcode: row.barcode,
        });
      }

      const result = {
        totalRows: input.rows.length,
        importedCount: importedProducts.length,
        failedCount: 0,
        products: importedProducts,
      };

      const batch = await tx.productImportBatch.create({
        data: {
          storeId,
          userId,
          requestId: input.requestId,
          payloadHash,
          productCount: importedProducts.length,
          result,
        },
        select: {
          id: true,
        },
      });

      return {
        replayed: false,
        batchId: batch.id,
        result,
      };
    },
    {
      isolationLevel: "Serializable",
      maxWait: 5000,
      timeout: 60000,
    }
  );
}

function getDatabaseErrorCode(
  error: unknown
): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }

  return undefined;
}

export async function createProductImport(
  storeId: string,
  userId: string,
  input: ProductImportCreateInput
) {
  const MAX_ATTEMPTS = 3;

  for (
    let attempt = 1;
    attempt <= MAX_ATTEMPTS;
    attempt++
  ) {
    try {
      return await executeProductImportTransaction(
        storeId,
        userId,
        input
      );
    } catch (error) {
      if (error instanceof ProductImportError) {
        throw error;
      }

      const code = getDatabaseErrorCode(error);

      const retryable =
        code === "P2034" ||
        code === "P2002";

      if (!retryable) {
        throw error;
      }

      if (attempt === MAX_ATTEMPTS) {
        throw new ProductImportError(
          "Concurrent import conflict. Retry using the same request ID.",
          409
        );
      }

      const delay =
        attempt * 150 +
        Math.floor(Math.random() * 100);

      await new Promise<void>(resolve => {
        setTimeout(resolve, delay);
      });
    }
  }

  throw new ProductImportError(
    "Unable to complete product import.",
    503
  );
}
