import { useEffect, useState } from "react";

import {
  apiRequest,
  ApiRequestError
} from "../services/api";

export interface ProductRequestNotification {
  id: string;
  type: "PRODUCT_REGISTRATION_REQUEST";
  title: string;
  barcode: string;
  productName: string;
  notes: string | null;
  status: "PENDING";
  requestedBy: {
    id: string;
    name: string;
    role: string;
  };
  createdAt: string;
}

interface ProductRequestNotificationData {
  total: number;
  pending: number;
  notifications: ProductRequestNotification[];
  hasMore: boolean;
}

interface ProductRequestNotificationResponse {
  success: boolean;
  data: ProductRequestNotificationData;
}

export function useProductRequestNotifications(
  isOpen: boolean,
  userRole: string,
  storeId?: string
) {
  const enabled = userRole === "OWNER" && Boolean(storeId);

  const [data, setData] =
    useState<ProductRequestNotificationData | null>(null);

  const [loadedStoreId, setLoadedStoreId] =
    useState<string | undefined>(undefined);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {

    setData(null);
    setError("");
    setLoadedStoreId(undefined);

    if (!enabled) {
      setLoading(false);
      return;
    }

    let active = true;
    let busy = false;
    let stopped = false;

    setLoading(true);

    async function load() {
      if (!active || busy || stopped) return;

      busy = true;

      try {
        const response =
          await apiRequest<ProductRequestNotificationResponse>(
            "/api/notifications/product-requests"
          );

        if (
          !response.success ||
          !response.data ||
          !Array.isArray(response.data.notifications) ||
          !Number.isInteger(response.data.total) ||
          response.data.total < 0
        ) {
          throw new Error("Invalid notification response.");
        }

        if (active) {
          setData(response.data);
          setLoadedStoreId(storeId);
          setError("");
        }

      } catch (err: unknown) {

        if (!active) return;

        setData(null);

        if (
          err instanceof ApiRequestError &&
          (err.status === 401 || err.status === 403)
        ) {
          stopped = true;
        }

        setError(
          "Unable to load product request notifications."
        );

      } finally {

        busy = false;

        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 60000);

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        void load();
      }
    }

    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    return () => {
      active = false;

      window.clearInterval(timer);

      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );
    };

  }, [isOpen, enabled, storeId]);

  return {
    data:
      enabled && loadedStoreId === storeId
        ? data
        : null,
    loading: enabled && loading,
    error: enabled ? error : "",
    enabled
  };
}
