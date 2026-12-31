import { isCheckoutEnabled } from "../lib/currency.js";
import { allocateSaleSerials } from "./industrySerialCheckout.service.js";
import { inspectIndustryCheckout } from "./industryCheckout.service.js";
import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";
import type { CreateSaleInput } from "../validators/pos.validator.js";
import { createCheckoutHash } from "./pos-idempotency.service.js";
import { createMerchantTransactionReference } from "../validators/merchantPayments.validator.js";

// Original disposable POS suite. The local certification fixture has a separate guard below.
export function isPosTestSplitEnabled() {
  const m = /^postgresql:\/\/(mb_pos_test_([a-f0-9]{12})):[a-f0-9]{64}@127\.0\.0\.1:5432\/(manabusiness_pos_test_\2)$/.exec(process.env.DATABASE_URL ?? "");
  return process.env.NODE_ENV === "test" &&
    process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS === "true" &&
    process.env.MB_POS_TEST_CONFIRMED === "yes" &&
    !!m && m[3] === process.env.MB_POS_ISOLATED_DB;
}

// Never enable an entire shared database. Only the generated fixture may opt in.
export async function splitEnabledForStore(
  storeId: string, tx: Prisma.TransactionClient = prisma
): Promise<boolean> {
  if (isPosTestSplitEnabled()) return true;
  const slug = process.env.MB_POS_SPLIT_FIXTURE;
  const configuredTestDb = process.env.MB_MERCHANT_PAYMENT_DB;
  const isolatedDb = configuredTestDb && /^mb_mp_rehearsal_[a-f0-9]{12}$/.test(configuredTestDb)
    ? configuredTestDb
    : "manabusiness_test";
  if (process.env.NODE_ENV !== "test" ||
      process.env.ENABLE_POS_TEST_SPLIT_PAYMENTS !== "true" ||
      process.env.MB_POS_TEST_CONFIRMED !== "yes" ||
      process.env.MB_POS_ISOLATED_DB !== isolatedDb ||
      !slug || !/^race-[0-9a-f-]{36}$/.test(slug)) return false;

  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:5432" ||
      url.pathname !== `/${isolatedDb}` || url.search || url.hash) return false;

  const [row] = await tx.$queryRaw<{ allowed: boolean }[]>`
    SELECT current_database() = ${isolatedDb}
      AND host(inet_server_addr()) = '127.0.0.1'
      AND inet_server_port() = 5432
      AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)
      AND EXISTS (SELECT 1 FROM "Store"
        WHERE id = ${storeId} AND slug = ${slug} AND name = ${slug})
    AS allowed`;
  return row?.allowed === true;
}

export class CheckoutConflictError extends Error {
  readonly status = 409;

  constructor(message: string) {
    super(message);
    this.name = "CheckoutConflictError";
  }
}

export async function searchProducts(
  storeId: string,
  search?: string
) {
  return prisma.product.findMany({
    where: {
      storeId,
      isActive: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { sku: { contains: search, mode: "insensitive" } },
              { barcode: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      sellingPrice: true, imageUrl: true, categoryId: true, category: { select: { id: true, name: true } },
      stock: true,
      unit: true,
    },
    orderBy: { name: "asc" },
    take: 30,
  });
}

export interface OfflineFinancialSnapshot {
  currency: string;
  items: {
    productId: string;
    quantity: number;
    unitPrice: number;
  }[];
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
}

export async function createSale(
  storeId: string,
  userId: string,
  input: CreateSaleInput,
  offlineSnapshot?: OfflineFinancialSnapshot
) {
  const requestId = input.requestId ?? null;
  const requestHash = requestId
    ? createCheckoutHash(input)
    : null;

  function verifyReplay<
    T extends {
      userId: string;
      requestHash: string | null;
    }
  >(sale: T): T {
    if (
      sale.userId !== userId ||
      sale.requestHash !== requestHash
    ) {
      throw new CheckoutConflictError(
        "Checkout request ID is already used."
      );
    }

    return sale;
  }

  try {
    return await prisma.$transaction(async (tx) => {

      // Serialize operations for the same checkout reference.
      if (requestId) {
        const lockKey =
          JSON.stringify(["sd-checkout-v1", storeId, requestId]);

        await tx.$queryRaw`
          SELECT 1 AS locked
          FROM pg_advisory_xact_lock(
            hashtextextended(${lockKey}, 0::bigint)
          )
        `;

        const reconciliation =
          await tx.checkoutReconciliation.findUnique({
            where: {
              storeId_requestId: {
                storeId,
                requestId
              }
            },
            select: {
              status: true
            }
          });

        if (reconciliation?.status === "CANCELLED") {
          throw new CheckoutConflictError(
            "This checkout reference has been cancelled."
          );
        }

        if (reconciliation?.status === "UNDER_REVIEW") {
          throw new CheckoutConflictError(
            "This checkout is under manager review."
          );
        }
      }

      if (requestId) {
        const previous = await tx.sale.findUnique({
          where: {
            storeId_requestId: {
              storeId,
              requestId,
            },
          },
          include: {
            items: {
          include: {
            industryAllocations: true,
          },
        },
        payments: true,
          },
        });

        if (previous) {
          return verifyReplay(previous);
        }
      }
    // Combine repeated products in the cart.
    const quantities = new Map<string, Prisma.Decimal>();

    for (const item of input.items) {
      const quantity = new Prisma.Decimal(item.quantity);
      const previous = quantities.get(item.productId);

      quantities.set(
        item.productId,
        previous ? previous.add(quantity) : quantity
      );
    }

    // Collect serial selections across the complete cart.
    const serialSelections = new Map<string, string[]>();
    const usedSerialIds = new Set<string>();

    for (const item of input.items) {
      if (!item.serialIds?.length) {
        continue;
      }

      if (item.quantity !== item.serialIds.length) {
        throw new CheckoutConflictError(
          "Serial selection must match product quantity."
        );
      }

      const selected =
        serialSelections.get(item.productId) ?? [];

      for (const serialId of item.serialIds) {
        if (usedSerialIds.has(serialId)) {
          throw new CheckoutConflictError(
            "Duplicate serial selection in cart."
          );
        }

        usedSerialIds.add(serialId);
        selected.push(serialId);
      }

      serialSelections.set(item.productId, selected);
    }

    for (const [productId, serialIds] of serialSelections) {
      const quantity = quantities.get(productId);

      if (
        !quantity ||
        !quantity.eq(serialIds.length) ||
        serialIds.length > 100
      ) {
        throw new CheckoutConflictError(
          "Invalid serial allocation quantity."
        );
      }
    }

    // Keep specialized checkout disabled until
    // inventory and returns integration is verified.
    if (serialSelections.size > 0) {
      throw new CheckoutConflictError(
        "Serial checkout is not enabled yet."
      );
    }

    const store = await tx.store.findUniqueOrThrow({
      where: { id: storeId },
      select: {
        currency: true,
        country: true
      }
    });

    const saleCurrency =
      store.currency.trim().toUpperCase();

    // Keep checkout restricted until all
    // financial modules support global currency.
    if (!isCheckoutEnabled(saleCurrency)) {
      throw new CheckoutConflictError(
        "Checkout is not enabled for this store currency."
      );
    }

const productIds = [...quantities.keys()];

    // Only products belonging to this store can be billed.
    const products = await tx.product.findMany({
      where: {
        id: { in: productIds },
        storeId,
        isActive: true,
      },
    });

    if (products.length !== productIds.length) {
      throw new Error("One or more products are unavailable.");
    }

    const productMap = new Map(
      products.map((product) => [product.id, product])
    );

    // Validate industry stock before financial processing.
    try {
      await inspectIndustryCheckout(
        tx,
        storeId,
        quantities
      );
    } catch (error) {
      throw new CheckoutConflictError(
        error instanceof Error
          ? error.message
          : "Industry checkout validation failed."
      );
    }

    let subtotal = new Prisma.Decimal(0);

    const saleItems = productIds.map((productId) => {
      const product = productMap.get(productId)!;
      const quantity = quantities.get(productId)!;

      if (product.stock.lessThan(quantity)) {
        throw new Error(`Insufficient stock for ${product.name}.`);
      }

      const lineTotal = product.sellingPrice
        .mul(quantity)
        .toDecimalPlaces(2);

      subtotal = subtotal.add(lineTotal);

      return {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity,
        unit: product.unit,
        unitPrice: product.sellingPrice,
        unitCost: product.purchasePrice,
        discountAmount: new Prisma.Decimal(0),
        lineTotal,
      };
    });

    subtotal = subtotal.toDecimalPlaces(2);

    const discountAmount = new Prisma.Decimal(
      input.discountAmount
    ).toDecimalPlaces(2);

    if (discountAmount.greaterThan(subtotal)) {
      throw new Error("Discount cannot exceed the subtotal.");
    }

    // Get store tax settings and allocate an invoice number.
    const settings = await tx.storeSetting.upsert({
      where: { storeId },
      create: { storeId },
      update: { invoiceCounter: { increment: 1 } },
      select: {
        taxEnabled: true,
        paymentCash: true,
        paymentUPI: true,
        paymentCard: true,
        merchantUpiVpa: true,
        taxPercentage: true,
        invoicePrefix: true,
        invoiceCounter: true,
      },
    });


    const allowedPayments = {
      CASH: settings.paymentCash,
      UPI: settings.paymentUPI && saleCurrency === "INR" && store.country === "India" && Boolean(settings.merchantUpiVpa),
      CARD: settings.paymentCard
    };

    if (input.paymentMethod !== "SPLIT" && !allowedPayments[input.paymentMethod]) {
      throw new Error(
        "Selected payment method is disabled."
      );
    }

    const taxableAmount = subtotal.sub(discountAmount);

    const taxAmount = settings.taxEnabled
      ? taxableAmount
          .mul(settings.taxPercentage)
          .div(100)
          .toDecimalPlaces(2)
      : new Prisma.Decimal(0);

    const totalAmount = taxableAmount
      .add(taxAmount)
      .toDecimalPlaces(2);

    const paymentRows: { method: "CASH" | "UPI" | "CARD"; amount: Prisma.Decimal; transactionReference: string; confirmationStatus: "MANUAL_CONFIRMED"; confirmationMode: "MANUAL"; merchantDestination: string | null; confirmedByUserId: string; confirmedAt: Date }[] = [];
    const paymentRow = (method: "CASH" | "UPI" | "CARD", amount: Prisma.Decimal) => ({
      method, amount, transactionReference: createMerchantTransactionReference(),
      confirmationStatus: "MANUAL_CONFIRMED" as const,
      confirmationMode: "MANUAL" as const,
      merchantDestination: method === "UPI" ? settings.merchantUpiVpa : null,
      confirmedByUserId: userId, confirmedAt: new Date()
    });
    if (input.paymentMethod === "SPLIT") {
      if (saleCurrency !== "INR" || !(await splitEnabledForStore(storeId, tx))) {
        throw new CheckoutConflictError("Split checkout is not enabled.");
      }
      if (!input.requestId || !input.payments || input.payments.length < 2 ||
          input.payments.length > 3 || new Set(input.payments.map(p => p.method)).size !== input.payments.length) {
        throw new CheckoutConflictError("Invalid split payment breakdown.");
      }
      for (const p of input.payments) {
        if (!allowedPayments[p.method] || !/^\d{1,10}(\.\d{1,2})?$/.test(p.amount)) {
          throw new CheckoutConflictError("Split payment method or amount is unavailable.");
        }
        const amount = new Prisma.Decimal(p.amount);
        if (!amount.isFinite() || amount.lte(0)) throw new CheckoutConflictError("Invalid split payment amount.");
        paymentRows.push(paymentRow(p.method, amount));
      }
      if (!paymentRows.reduce((sum,p)=>sum.plus(p.amount),new Prisma.Decimal(0)).eq(totalAmount)) {
        throw new CheckoutConflictError("Split payment total differs from server invoice total.");
      }
    } else {
      paymentRows.push(paymentRow(input.paymentMethod, totalAmount));
    }

    const invoiceNumber =
      `${settings.invoicePrefix}-${String(settings.invoiceCounter).padStart(6, "0")}`;

    // Validate the customer belongs to this store.
    let customer: { name: string; phone: string | null } | null = null;

    if (input.customerId) {
      customer = await tx.customer.findFirst({
        where: {
          id: input.customerId,
          storeId,
          isActive: true,
        },
        select: {
          name: true,
          phone: true,
        },
      });

      if (!customer) {
        throw new Error("Selected customer is unavailable.");
      }
    }

        // OFFLINE_FINANCIAL_VALIDATION_V1
    if (offlineSnapshot) {
      const reject = (message: string): never => {
        throw new CheckoutConflictError(
          "OFFLINE_REVIEW_REQUIRED: " + message
        );
      };

      if (
        !requestId ||
        input.paymentMethod !== "CASH" ||
        saleCurrency !== "INR" ||
        offlineSnapshot.currency !== saleCurrency
      ) {
        reject("Invalid offline cash transaction.");
      }

      if (
        offlineSnapshot.items.length !== saleItems.length ||
        new Set(
          offlineSnapshot.items.map(item => item.productId)
        ).size !== saleItems.length
      ) {
        reject("Product list changed.");
      }

      const expected = new Map(
        offlineSnapshot.items.map(item => [
          item.productId,
          item
        ])
      );

      for (const item of saleItems) {
        const snapshot = expected.get(item.productId);

        if (
          !snapshot ||
          !Number.isFinite(snapshot.quantity) ||
          !Number.isFinite(snapshot.unitPrice) ||
          !item.quantity.eq(snapshot.quantity) ||
          !item.unitPrice.eq(snapshot.unitPrice)
        ) {
          reject("Product price or quantity changed.");
        }
      }

      const currentTaxRate = settings.taxEnabled
        ? settings.taxPercentage
        : new Prisma.Decimal(0);

      const checks: [
        Prisma.Decimal,
        number,
        string
      ][] = [
        [subtotal, offlineSnapshot.subtotal, "Subtotal"],
        [discountAmount, offlineSnapshot.discountAmount, "Discount"],
        [currentTaxRate, offlineSnapshot.taxRate, "Tax rate"],
        [taxAmount, offlineSnapshot.taxAmount, "Tax amount"],
        [totalAmount, offlineSnapshot.totalAmount, "Final total"]
      ];

      for (const [actual, cached, label] of checks) {
        if (
          !Number.isFinite(cached) ||
          !actual.eq(cached)
        ) {
          reject(label + " changed.");
        }
      }
    }

    // Deduct stock safely inside the same transaction.
    for (const [productId, quantity] of quantities) {
      const product = productMap.get(productId)!;

      if (
        quantity.lte(0) ||
        quantity.decimalPlaces() > 3 ||
        (
          ["pcs", "dozen"].includes(product.unit) &&
          !quantity.isInteger()
        )
      ) {
        throw new Error(
          `Invalid sale quantity for ${product.name}.`
        );
      }

      const result = await tx.product.updateMany({
        where: {
          id: productId,
          storeId,
          isActive: true,
          stock: { gte: quantity },
          purchasePrice: product.purchasePrice,
          sellingPrice: product.sellingPrice,
        },
        data: {
          stock: { decrement: quantity },
        },
      });

      if (result.count !== 1) {
        throw new Error(
          "Stock changed during checkout. Please try again."
        );
      }

      const updatedProduct = await tx.product.findFirstOrThrow({
        where: {
          id: productId,
          storeId,
        },
        select: {
          stock: true,
        },
      });

      const newStock = updatedProduct.stock;
      const previousStock = newStock.plus(quantity);

      await tx.stockMovement.create({
        data: {
          storeId,
          productId,
          userId,
          type: "SALE",
          quantity,
          previousStock,
          newStock,
          reason: "POS sale",
          reference: invoiceNumber,
        },
      });
    }

// Save sale, items and payment together.
    const completedSale = await tx.sale.create({
      data: {
        currency: saleCurrency,
        storeId,
        userId,
        customerId: input.customerId ?? null,
        requestId,
        requestHash,
        invoiceNumber,
        customerName: customer?.name ?? null,
        customerPhone: customer?.phone ?? null,
        subtotal,
        discountAmount,
        taxRate: settings.taxEnabled
          ? settings.taxPercentage
          : new Prisma.Decimal(0),
        taxAmount,
        totalAmount,
        notes: input.notes ?? null,

        items: {
          create: saleItems,
        },

        payments: {
          create: paymentRows,
        },
      },
      include: {
        items: {
          include: {
            industryAllocations: true,
          },
        },
        payments: true,
      },
    });

    await tx.merchantPaymentAudit.createMany({
      data: completedSale.payments.map(payment => ({
        storeId,
        paymentId: payment.id,
        userId,
        action: "MANUAL_PAYMENT_RECORDED",
        details: { method: payment.method, amount: payment.amount.toString(), confirmationStatus: "MANUAL_CONFIRMED" }
      }))
    });

    // Serial allocations must execute inside
    // the same sale transaction.
    for (const saleItem of completedSale.items) {
      if (!saleItem.productId) {
        continue;
      }

      const serialIds =
        serialSelections.get(saleItem.productId);

      if (!serialIds?.length) {
        continue;
      }

      await allocateSaleSerials(tx, {
        storeId,
        productId: saleItem.productId,
        saleItemId: saleItem.id,
        serialIds,
      });
    }

    return completedSale;
    });
  } catch (error) {
    if (requestId) {
      const previous = await prisma.sale.findUnique({
        where: {
          storeId_requestId: {
            storeId,
            requestId,
          },
        },
        include: {
          items: {
          include: {
            industryAllocations: true,
          },
        },
        payments: true,
        },
      });

      if (previous) {
        return verifyReplay(previous);
      }
    }

    throw error;
  }
}
