import { prisma } from "../lib/prisma.js";

import {
  ProductRequestError
} from "./product-request.service.js";

import type {
  RejectProductRequestInput
} from "../validators/product-request-review.validator.js";

export async function rejectProductRequest(
  storeId: string,
  reviewerId: string,
  requestId: string,
  input: RejectProductRequestInput
) {
  const reason = input.reason.trim();

  if (reason.length < 3 || reason.length > 500) {
    throw new ProductRequestError(
      400,
      "Rejection reason must contain 3 to 500 characters."
    );
  }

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
        id: true,
        name: true
      }
    });

    if (!owner) {
      throw new ProductRequestError(
        403,
        "Only an active store owner can reject requests."
      );
    }

    // Find request within the current store.
    const request =
      await tx.productRegistrationRequest.findFirst({
        where: {
          id: requestId,
          storeId
        },
        select: {
          id: true,
          barcode: true,
          status: true,
          requestedById: true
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

    const reviewedAt = new Date();

    // Reject only if request is still pending.
    const updated =
      await tx.productRegistrationRequest.updateMany({
        where: {
          id: request.id,
          storeId,
          status: "PENDING"
        },
        data: {
          status: "REJECTED",
          rejectionReason: reason,
          reviewedById: reviewerId,
          reviewedAt,
          productId: null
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
      barcode: request.barcode,
      status: "REJECTED" as const,
      rejectionReason: reason,
      reviewedAt,
      reviewedBy: {
        id: owner.id,
        name: owner.name
      }
    };

  }, {
    isolationLevel: "Serializable"
  });
}
