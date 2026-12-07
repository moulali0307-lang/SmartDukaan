import { prisma } from "../lib/prisma.js";

import {
  ProductRequestError
} from "./product-request.service.js";

import type {
  ApproveProductRequestInput
} from "../validators/product-request-review.validator.js";

export async function approveProductRequest(
  storeId: string,
  reviewerId: string,
  requestId: string,
  input: ApproveProductRequestInput
) {
  return prisma.$transaction(async (tx) => {

    // Verify active owner permission.
    const owner = await tx.user.findFirst({
      where: {
        id: reviewerId,
        storeId,
        role: "OWNER",
        isActive: true,
        store: {
          status: "ACTIVE"
        }
      },
      select: {
        id: true
      }
    });

    if (!owner) {
      throw new ProductRequestError(
        403,
        "Only an active store owner can approve requests."
      );
    }

    // Find request within the authenticated store.
    const request =
      await tx.productRegistrationRequest.findFirst({
        where: {
          id: requestId,
          storeId
        }
      });

    if (!request) {
      throw new ProductRequestError(
        404,
        "Registration request not found."
      );
    }

    if (request.status !== "PENDING") {
      throw new ProductRequestError(
        409,
        "This request has already been reviewed."
      );
    }

    // Prevent duplicate barcode registration.
    const existingProduct = await tx.product.findFirst({
      where: {
        storeId,
        barcode: request.barcode
      },
      select: {
        id: true
      }
    });

    if (existingProduct) {
      throw new ProductRequestError(
        409,
        "A product already exists for this barcode."
      );
    }

    // Prevent duplicate SKU.
    if (input.sku) {
      const existingSku = await tx.product.findFirst({
        where: {
          storeId,
          sku: input.sku
        },
        select: {
          id: true
        }
      });

      if (existingSku) {
        throw new ProductRequestError(
          409,
          "This SKU is already registered."
        );
      }
    }

    // Validate category ownership and status.
    if (input.categoryId) {
      const category = await tx.category.findFirst({
        where: {
          id: input.categoryId,
          storeId,
          isActive: true
        },
        select: {
          id: true
        }
      });

      if (!category) {
        throw new ProductRequestError(
          400,
          "Invalid or inactive category."
        );
      }
    }

    // Create product using original request barcode.
    const product = await tx.product.create({
      data: {
        storeId,
        categoryId: input.categoryId ?? null,
        name: input.name,
        sku: input.sku ?? null,
        barcode: request.barcode,
        description: input.description ?? null,
        purchasePrice: input.purchasePrice,
        sellingPrice: input.sellingPrice,
        stock: input.stock,
        minStock: input.minStock,
        unit: input.unit,
        isActive: true
      }
    });

    // Record opening stock history.
    if (product.stock.gt(0)) {
      await tx.stockMovement.create({
        data: {
          storeId,
          productId: product.id,
          userId: reviewerId,
          type: "OPENING",
          quantity: product.stock,
          previousStock: 0,
          newStock: product.stock,
          reason: "Opening stock from approved product request",
          reference: request.id
        }
      });
    }

    // Atomically approve only a pending request.
    const updated =
      await tx.productRegistrationRequest.updateMany({
        where: {
          id: request.id,
          storeId,
          status: "PENDING"
        },
        data: {
          status: "APPROVED",
          productId: product.id,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          rejectionReason: null
        }
      });

    if (updated.count !== 1) {
      throw new ProductRequestError(
        409,
        "Request status changed. Please refresh."
      );
    }

    return {
      requestId: request.id,
      status: "APPROVED" as const,
      product: {
        id: product.id,
        name: product.name,
        barcode: product.barcode,
        sku: product.sku,
        sellingPrice: product.sellingPrice,
        stock: product.stock,
        unit: product.unit
      }
    };

  }, {
    isolationLevel: "Serializable"
  });
}
