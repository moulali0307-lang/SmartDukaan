import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";
import type {
  ReturnPreviewInput,
} from "../validators/salesReturns.validator.js";

const zero = () => new Prisma.Decimal(0);

export class SalesReturnError extends Error {
  constructor(
    message: string,
    public readonly status = 400
  ) {
    super(message);
    this.name = "SalesReturnError";
  }
}

function money(value: Prisma.Decimal) {
  return value.toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP
  );
}

export async function calculateReturnPreview(
  storeId: string,
  input: ReturnPreviewInput,
  tx: Prisma.TransactionClient = prisma
) {
  const sale = await tx.sale.findFirst({
    where: {
      id: input.saleId,
      storeId,
      status: "COMPLETED",
    },
    include: {
      payments: true,
      creditEntries: true,
      items: {
        include: {
          returnItems: true,
        },
      },
      returns: true,
    },
  });

  if (!sale) {
    throw new SalesReturnError(
      "Original invoice not found.",
      404
    );
  }

  if (sale.creditEntries.length > 0) {
    throw new SalesReturnError(
      "Credit invoices require Udhaar adjustment."
    );
  }

  const paidAmount = sale.payments.reduce(
    (sum, payment) => sum.plus(payment.amount),
    zero()
  );

  if (!paidAmount.equals(sale.totalAmount)) {
    throw new SalesReturnError(
      "Invoice payment reconciliation required."
    );
  }

  const originalSubtotal = sale.items.reduce(
    (sum, item) => sum.plus(item.lineTotal),
    zero()
  );

  if (
    !originalSubtotal.equals(sale.subtotal) ||
    sale.subtotal.lt(0) ||
    sale.discountAmount.lt(0) ||
    sale.discountAmount.gt(sale.subtotal) ||
    sale.taxAmount.lt(0) ||
    !sale.subtotal
      .minus(sale.discountAmount)
      .plus(sale.taxAmount)
      .equals(sale.totalAmount)
  ) {
    throw new SalesReturnError(
      "Original invoice totals require reconciliation."
    );
  }

  const selected = new Map(
    input.items.map(item => [item.saleItemId, item])
  );

  if (selected.size !== input.items.length) {
    throw new SalesReturnError(
      "Duplicate return items."
    );
  }

  const sortedItems = [...sale.items].sort(
    (a, b) => a.id.localeCompare(b.id)
  );

  let cumulativeSubtotal = zero();

  let subtotal = zero();
  let discountAmount = zero();
  let taxAmount = zero();
  let totalAmount = zero();

  const items = [];

  for (const original of sortedItems) {

    const previousSubtotal = cumulativeSubtotal;

    cumulativeSubtotal =
      cumulativeSubtotal.plus(original.lineTotal);

    function allocate(
      amount: Prisma.Decimal,
      cumulative: Prisma.Decimal
    ) {
      if (originalSubtotal.isZero()) {
        return zero();
      }

      return money(
        amount.mul(cumulative).div(originalSubtotal)
      );
    }

    const lineDiscount = allocate(
      sale.discountAmount,
      cumulativeSubtotal
    ).minus(
      allocate(
        sale.discountAmount,
        previousSubtotal
      )
    );

    const lineTax = allocate(
      sale.taxAmount,
      cumulativeSubtotal
    ).minus(
      allocate(
        sale.taxAmount,
        previousSubtotal
      )
    );

    const requested = selected.get(original.id);

    if (!requested) continue;

    selected.delete(original.id);

    const quantity = new Prisma.Decimal(
      requested.quantity
    );

    if (
      original.quantity.lte(0) ||
      quantity.lte(0) ||
      quantity.decimalPlaces() > 3 ||
      (
        ["pcs", "dozen"].includes(original.unit) &&
        !quantity.isInteger()
      )
    ) {
      throw new SalesReturnError(
        `Invalid quantity for ${original.productName}.`
      );
    }

    const returnedQuantity =
      original.returnItems.reduce(
        (sum, item) => sum.plus(item.quantity),
        zero()
      );

    const availableQuantity =
      original.quantity.minus(returnedQuantity);

    if (quantity.gt(availableQuantity)) {
      throw new SalesReturnError(
        `Only ${availableQuantity.toString()} ` +
        `${original.unit} available to return ` +
        `for ${original.productName}.`
      );
    }

    const newReturnedQuantity =
      returnedQuantity.plus(quantity);

    function proportional(
      amount: Prisma.Decimal,
      qty: Prisma.Decimal
    ) {
      return money(
        amount.mul(qty).div(original.quantity)
      );
    }

    const itemSubtotal = proportional(
      original.lineTotal,
      newReturnedQuantity
    ).minus(
      proportional(
        original.lineTotal,
        returnedQuantity
      )
    );

    const itemDiscount = proportional(
      lineDiscount,
      newReturnedQuantity
    ).minus(
      proportional(
        lineDiscount,
        returnedQuantity
      )
    );

    const itemTax = proportional(
      lineTax,
      newReturnedQuantity
    ).minus(
      proportional(
        lineTax,
        returnedQuantity
      )
    );

    const refundAmount = itemSubtotal
      .minus(itemDiscount)
      .plus(itemTax);

    if (refundAmount.lt(0)) {
      throw new SalesReturnError(
        "Refund rounding requires reconciliation."
      );
    }

    if (
      requested.condition === "RESELLABLE" &&
      !original.productId
    ) {
      throw new SalesReturnError(
        "Original product is unavailable for restocking."
      );
    }

    subtotal = subtotal.plus(itemSubtotal);
    discountAmount = discountAmount.plus(itemDiscount);
    taxAmount = taxAmount.plus(itemTax);
    totalAmount = totalAmount.plus(refundAmount);

    items.push({
      saleItemId: original.id,
      productId: original.productId,
      productName: original.productName,
      unit: original.unit,
      quantity,
      unitPrice: original.unitPrice,
      discountAmount: itemDiscount,
      taxAmount: itemTax,
      refundAmount,
      condition: requested.condition,
      restocked: false,
    });
  }

  if (selected.size > 0) {
    throw new SalesReturnError(
      "One or more items do not belong to this invoice."
    );
  }

  if (items.length === 0) {
    throw new SalesReturnError(
      "Select at least one return item."
    );
  }

  const previouslyReturnedAmount =
    sale.returns.reduce(
      (sum, item) => sum.plus(item.totalAmount),
      zero()
    );

  const remainingRefundAmount =
    sale.totalAmount.minus(previouslyReturnedAmount);

  if (totalAmount.gt(remainingRefundAmount)) {
    throw new SalesReturnError(
      "Refund exceeds remaining invoice amount."
    );
  }

  return {
    saleId: sale.id,
    invoiceNumber: sale.invoiceNumber,
    customerName: sale.customerName,
    originalTotal: sale.totalAmount,
    previouslyReturnedAmount,
    remainingRefundAmount,
    subtotal,
    discountAmount,
    taxAmount,
    totalAmount,
    items,
    payments: sale.payments,
  };
}