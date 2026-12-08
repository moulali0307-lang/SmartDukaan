import { randomUUID } from "node:crypto";
import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";

import type {
  CreateSaleReturnInput,
} from "../validators/salesReturns.validator.js";

import {
  calculateReturnPreview,
  SalesReturnError,
} from "./salesReturnCalculation.service.js";

import {
  createReturnHash,
} from "./salesReturnIdempotency.service.js";

import {
  restoreReturnInventory,
} from "./salesReturnInventory.service.js";

export async function createSalesReturn(
  storeId: string,
  userId: string,
  input: CreateSaleReturnInput
) {
  const requestHash = createReturnHash(input);

  try {
    return await prisma.$transaction(
      async (tx) => {

        const user = await tx.user.findFirst({
          where: {
            id: userId,
            storeId,
            isActive: true,
            role: {
              in: ["OWNER", "MANAGER"],
            },
          },
        });

        if (!user) {
          throw new SalesReturnError(
            "Return permission denied.",
            403
          );
        }

        const previous =
          await tx.saleReturn.findUnique({
            where: {
              storeId_requestId: {
                storeId,
                requestId: input.requestId,
              },
            },
            include: {
              items: true,
              refunds: true,
            },
          });

        if (previous) {
          if (
            previous.requestHash !== requestHash ||
            previous.userId !== userId
          ) {
            throw new SalesReturnError(
              "Return request ID already used.",
              409
            );
          }

          return previous;
        }

        const preview =
          await calculateReturnPreview(
            storeId,
            input,
            tx
          );

        // Only fully paid, single-method invoices.
        if (preview.payments.length !== 1) {
          throw new SalesReturnError(
            "Mixed payment returns require manual review."
          );
        }

        if (
          preview.payments[0]?.method !==
          input.refundMethod
        ) {
          throw new SalesReturnError(
            "Refund must use original payment method."
          );
        }

        // Enable cash refunds only after register integration.
        if (input.refundMethod === "CASH") {
          throw new SalesReturnError(
            "Cash refund integration is not enabled yet.",
            409
          );
        }

        if (preview.totalAmount.lte(0)) {
          throw new SalesReturnError(
            "Zero-value returns require manual review."
          );
        }

        const returnNumber =
          `RET-${randomUUID().toUpperCase()}`;

        const saleReturn =
          await tx.saleReturn.create({
            data: {
              storeId,
              saleId: input.saleId,
              userId,
              returnNumber,
              requestId: input.requestId,
              requestHash,
              subtotal: preview.subtotal,
              discountAmount: preview.discountAmount,
              taxAmount: preview.taxAmount,
              totalAmount: preview.totalAmount,
              reason: input.reason,
              notes: input.notes ?? null,
            },
          });

        for (const item of preview.items) {
          const restocked =
            await restoreReturnInventory(
              tx,
              storeId,
              userId,
              returnNumber,
              item
            );

          await tx.saleReturnItem.create({
            data: {
              saleReturnId: saleReturn.id,
              saleItemId: item.saleItemId,
              productId: item.productId,
              productName: item.productName,
              unit: item.unit,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discountAmount: item.discountAmount,
              taxAmount: item.taxAmount,
              refundAmount: item.refundAmount,
              condition: item.condition,
              restocked,
            },
          });
        }

        await tx.saleRefund.create({
          data: {
            saleReturnId: saleReturn.id,
            method: input.refundMethod,
            amount: preview.totalAmount,
            status: "PENDING",
            reference: input.reference ?? null,
            notes: "Awaiting external refund confirmation.",
          },
        });

        return tx.saleReturn.findUniqueOrThrow({
          where: {
            id: saleReturn.id,
          },
          include: {
            items: true,
            refunds: true,
          },
        });
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 15000,
      }
    );
  } catch (error) {
    if (
      error instanceof
        Prisma.PrismaClientKnownRequestError &&
      ["P2002", "P2034"].includes(error.code)
    ) {
      throw new SalesReturnError(
        "Concurrent return request. Retry with the same request ID.",
        409
      );
    }

    throw error;
  }
}