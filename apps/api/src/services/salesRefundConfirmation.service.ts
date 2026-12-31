import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";
import {
  SalesReturnError,
} from "./salesReturnCalculation.service.js";

export async function confirmSalesRefund(
  storeId: string,
  userId: string,
  refundId: string,
  reference: string
) {
  const paymentReference = reference.trim();

  if (
    paymentReference.length < 3 ||
    paymentReference.length > 150
  ) {
    throw new SalesReturnError(
      "Enter a valid refund reference.",
      400
    );
  }

  try {
    return await prisma.$transaction(
      async tx => {

        const user = await tx.user.findFirst({
          where: {
            id: userId,
            storeId,
            isActive: true,
            role: {
              in: ["OWNER", "MANAGER"],
            },
            store: {
              status: "ACTIVE",
            },
          },
          select: {
            id: true,
          },
        });

        if (!user) {
          throw new SalesReturnError(
            "Refund confirmation permission denied.",
            403
          );
        }

        const refund = await tx.saleRefund.findFirst({
          where: {
            id: refundId,
            saleReturn: {
              storeId,
            },
          },
        });

        if (!refund) {
          throw new SalesReturnError(
            "Refund record not found.",
            404
          );
        }

        if (refund.method === "CASH") {
          throw new SalesReturnError(
            "Cash refund confirmation is not supported here.",
            400
          );
        }

        if (refund.status === "COMPLETED") {

          if (refund.reference === paymentReference) {
            return refund;
          }

          throw new SalesReturnError(
            "This refund has already been completed.",
            409
          );
        }

        if (refund.status !== "PENDING") {
          throw new SalesReturnError(
            "Only pending refunds can be confirmed.",
            409
          );
        }

        const duplicate = await tx.saleRefund.findFirst({
          where: {
            id: {
              not: refundId,
            },
            method: refund.method,
            reference: paymentReference,
            status: "COMPLETED",
            saleReturn: {
              storeId,
            },
          },
          select: {
            id: true,
          },
        });

        if (duplicate) {
          throw new SalesReturnError(
            "This payment reference is already in use.",
            409
          );
        }

        const updated = await tx.saleRefund.updateMany({
          where: {
            id: refundId,
            status: "PENDING",
            saleReturn: {
              storeId,
            },
          },
          data: {
            status: "COMPLETED",
            reference: paymentReference,
            refundedAt: new Date(),
            confirmationMode: "MANUAL",
            confirmedByUserId: userId,
            confirmedAt: new Date(),
            notes: `External refund manually confirmed by user ${userId}.`,
          },
        });

        if (updated.count !== 1) {
          throw new SalesReturnError(
            "Refund status changed. Please refresh.",
            409
          );
        }

        const confirmed = await tx.saleRefund.findUniqueOrThrow({
          where: {
            id: refundId,
          },
        });
        await tx.merchantPaymentAudit.create({
          data: {
            storeId, userId, action: "EXTERNAL_REFUND_MANUALLY_CONFIRMED",
            details: { refundId, method: confirmed.method, amount: confirmed.amount.toString() }
          }
        });
        return confirmed;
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
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2034", "P2002"].includes(error.code)
    ) {
      throw new SalesReturnError(
        "Concurrent refund update. Please retry.",
        409
      );
    }

    throw error;
  }
}
