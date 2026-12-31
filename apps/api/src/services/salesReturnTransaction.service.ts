import { randomUUID } from "node:crypto";
import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";
import { calculateCash } from "../routes/cashRegister.routes.js";
import {
  getBusinessDate,
  validateTimezone,
} from "../lib/timezone.js";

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
            store: { status: "ACTIVE" },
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

        type RefundMethod = "CASH" | "UPI" | "CARD";

        const methods: RefundMethod[] = [
          "CASH", "UPI", "CARD"
        ];

        const paid = new Map<RefundMethod, Prisma.Decimal>();

        for (const method of methods) {
          paid.set(method, new Prisma.Decimal(0));
        }

        for (const payment of preview.payments) {
          if (!methods.includes(payment.method)) {
            throw new SalesReturnError(
              "Unsupported original payment method."
            );
          }

          if (payment.amount.lte(0)) {
            throw new SalesReturnError(
              "Invalid original payment amount."
            );
          }

          paid.set(
            payment.method,
            paid.get(payment.method)!.plus(payment.amount)
          );
        }

        if (!paid.get(input.refundMethod)?.gt(0)) {
          throw new SalesReturnError(
            "Refund must use an original payment method."
          );
        }

        const previousRefunds = await tx.saleRefund.findMany({
          where: {
            saleReturn: {
              storeId,
              saleId: input.saleId,
            },
          },
          select: {
            method: true,
            amount: true,
            status: true,
          },
        });

        const previousTotal = previousRefunds.reduce(
          (sum, refund) => sum.plus(refund.amount),
          new Prisma.Decimal(0)
        );

        if (!previousTotal.equals(preview.previouslyReturnedAmount)) {
          throw new SalesReturnError(
            "Previous refund reconciliation required.",
            409
          );
        }

        for (const refund of previousRefunds) {
          if (
            !methods.includes(refund.method) ||
            refund.amount.lte(0)
          ) {
            throw new SalesReturnError(
              "Invalid previous refund record.",
              409
            );
          }

          paid.set(
            refund.method,
            paid.get(refund.method)!.minus(refund.amount)
          );
        }

        for (const method of methods) {
          if (paid.get(method)!.lt(0)) {
            throw new SalesReturnError(
              "Previous refund exceeds original payment.",
              409
            );
          }
        }

        const allocations: {
          method: RefundMethod;
          amount: Prisma.Decimal;
        }[] = [];

        let remaining = preview.totalAmount;

        for (const method of [input.refundMethod, ...methods.filter(m => m !== input.refundMethod)]) {
          const available = paid.get(method)!;

          if (remaining.lte(0) || available.lte(0)) {
            continue;
          }

          const amount = available.lt(remaining)
            ? available
            : remaining;

          allocations.push({ method, amount });

          remaining = remaining.minus(amount);
        }

        if (!remaining.isZero()) {
          throw new SalesReturnError(
            "Refund exceeds available original payments.",
            409
          );
        }

        const cashRefundAmount =
          allocations.find(a => a.method === "CASH")?.amount
          ?? new Prisma.Decimal(0);

        let cashRegisterId: string | null = null;

        if (cashRefundAmount.gt(0)) {

          if (preview.totalAmount.lte(0)) {
            throw new SalesReturnError(
              "Invalid cash refund amount.",
              400
            );
          }

          const settings =
            await tx.storeSetting.findUniqueOrThrow({
              where: { storeId },
              select: { timezone: true },
            });

          const businessDate = getBusinessDate(
            validateTimezone(settings.timezone)
          );

          const register =
            await tx.cashRegister.findFirst({
              where: {
                storeId,
                businessDate,
                status: "OPEN",
              },
            });

          if (!register) {
            throw new SalesReturnError(
              "Open today's cash register before refunding cash.",
              409
            );
          }

          const locked =
            await tx.cashRegister.updateMany({
              where: {
                id: register.id,
                storeId,
                status: "OPEN",
              },
              data: {
                updatedAt: new Date(),
              },
            });

          if (locked.count !== 1) {
            throw new SalesReturnError(
              "Cash register changed. Please retry.",
              409
            );
          }

          const balance = await calculateCash(
            tx,
            storeId,
            register.id,
            register.businessDate,
            register.openingCash.toString(),
            new Date()
          );

          const availableCash =
            new Prisma.Decimal(balance.expectedCash);

          if (availableCash.lt(cashRefundAmount)) {
            throw new SalesReturnError(
              "Insufficient cash in register.",
              409
            );
          }

          cashRegisterId = register.id;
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

        for (const allocation of allocations) {
          const isCash = allocation.method === "CASH";

          const refund = await tx.saleRefund.create({
            data: {
              saleReturnId: saleReturn.id,
              method: allocation.method,
              amount: allocation.amount,
              cashRegisterId: isCash
                ? cashRegisterId
                : null,
              status: isCash
                ? "COMPLETED"
                : "PENDING",
              confirmedByUserId: isCash ? userId : null,
              confirmedAt: isCash ? new Date() : null,
              refundedAt: isCash
                ? new Date()
                : null,
              reference: allocations.length === 1
                ? input.reference ?? null
                : null,
              notes: isCash
                ? "Cash refund recorded against open cash register."
                : "Awaiting external refund confirmation.",
            },
          });
          await tx.merchantPaymentAudit.create({
            data: {
              storeId,
              userId,
              action: isCash ? "CASH_REFUND_RECORDED" : "EXTERNAL_REFUND_PENDING",
              details: { refundId: refund.id, method: refund.method, amount: refund.amount.toString(), status: refund.status, confirmationMode: "MANUAL" }
            }
          });
        }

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
