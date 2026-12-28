import {
  apiRequest,
  ApiRequestError,
  getSharedSessionId,
  getAccessToken
} from "../api";

import {
  getOfflineCashSales,
  updateOfflineCashStatus
} from "./offlineCashQueue";

export const offlineCashEnabled =
  import.meta.env.VITE_OFFLINE_CASH_ENABLED === "true";

interface SyncResponse {
  success: boolean;
  data: {
    requestId: string;
    serverSaleId: string;
    invoiceNumber: string;
    totalAmount: string | number;
    status: "SYNCED";
  };
}

export async function synchronizeOfflineCashSales(
  storeId: string,
  userId: string
): Promise<void> {

  if (
    !offlineCashEnabled ||
    !navigator.onLine ||
    !navigator.locks ||
    !getAccessToken()
  ) return;

  const session = getSharedSessionId();

  const validSession = () =>
    !!session && !!getAccessToken() &&
    session === getSharedSessionId();

  await navigator.locks.request(
    "mb-offline-sync:" + JSON.stringify([storeId, userId]),
    { ifAvailable: true },

    async lock => {

      if (!lock || !validSession()) return;

      // Never submit an old account's browser queue under the current token.
      // A caller's store/user props alone are not authoritative.
      try {
        const profile = await apiRequest<{success:boolean;data:{id:string;store:{id:string}}}>("/api/auth/me");
        if (!validSession() || !profile.success ||
            profile.data?.id !== userId || profile.data?.store?.id !== storeId) return;
      } catch {
        return; // Preserve pending records when identity cannot be verified.
      }

      const sales = await getOfflineCashSales(
        storeId,
        userId
      );

      for (const sale of sales) {

        if (!navigator.onLine || !validSession()) break;

        if (
          sale.status === "SYNCED" ||
          sale.status === "REVIEW_REQUIRED"
        ) continue;

        // Avoid excessive automatic retries.
        if (
          sale.attempts > 0 &&
          Date.now() - Date.parse(sale.updatedAt) < 30000
        ) continue;

        await updateOfflineCashStatus(
          storeId,
          userId,
          sale.requestId,
          "SYNCING"
        );

        if (!validSession()) break;

        try {

          const response = await apiRequest<SyncResponse>(
            "/api/pos/sales/offline-sync",
            {
              method: "POST",
              body: JSON.stringify({
                requestId: sale.requestId,
                currency: sale.currency,

                items: sale.items.map(item => ({
                  productId: item.productId,
                  quantity: item.quantity,
                  unitPrice: item.unitPrice
                })),

                subtotal: sale.subtotal,
                discountAmount: sale.discountAmount,
                taxRate: sale.taxRate,
                taxAmount: sale.taxAmount,
                totalAmount: sale.totalAmount
              })
            }
          );

          if (!validSession()) break;

          if (
            !response.success ||
            response.data.status !== "SYNCED" ||
            response.data.requestId !== sale.requestId ||
            !response.data.serverSaleId ||
            !response.data.invoiceNumber ||
            Number(response.data.totalAmount) !== sale.totalAmount
          ) {
            throw new Error("Server confirmation unavailable.");
          }

          await updateOfflineCashStatus(
            storeId,
            userId,
            sale.requestId,
            "SYNCED",
            {
              serverSaleId: response.data.serverSaleId,
              invoiceNumber: response.data.invoiceNumber,
              reviewReason: ""
            }
          );

        } catch (error) {

          if (!validSession()) break;

          const status =
            error instanceof ApiRequestError
              ? error.status
              : 0;

          const message =
            error instanceof Error
              ? error.message
              : "Synchronization unavailable.";

          if (status === 400 || status === 409) {

            await updateOfflineCashStatus(
              storeId,
              userId,
              sale.requestId,
              "REVIEW_REQUIRED",
              { reviewReason: message }
            );

            // Stop until the conflict is reviewed.
            break;

          } else {

            await updateOfflineCashStatus(
              storeId,
              userId,
              sale.requestId,
              "PENDING",
              { reviewReason: message }
            );

            // Network, permission or uncertain result:
            // preserve the original request ID.
            break;
          }
        }
      }
    }
  );
}