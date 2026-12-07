export interface CheckoutPayload {
  customerId?: string | null;
  items: {
    productId: string;
    quantity: number;
  }[];
  discountAmount: number;
  paymentMethod: "CASH" | "UPI" | "CARD";
  notes?: string | null;
}

export interface CheckoutRequest {
  requestId: string;
  body: string;
}

export function prepareCheckoutRequest(
  payload: CheckoutPayload
): CheckoutRequest {
  if (payload.items.length === 0) {
    throw new Error("Cart is empty.");
  }

  const requestId = crypto.randomUUID();

  return {
    requestId,
    body: JSON.stringify({
      requestId,
      customerId: payload.customerId ?? null,
      items: payload.items.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
      discountAmount: payload.discountAmount,
      paymentMethod: payload.paymentMethod,
      notes: payload.notes ?? null,
    }),
  };
}