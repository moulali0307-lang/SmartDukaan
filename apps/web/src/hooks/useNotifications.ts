import { useEffect, useState } from "react";
import {
  apiRequest,
  ApiRequestError,
} from "../services/api";

export interface StockNotification {
  id: string;
  productName: string;
  stock: string;
  minStock: string;
  unit: string;
  type: "LOW_STOCK" | "OUT_OF_STOCK";
}

interface NotificationData {
  total: number;
  lowStock: number;
  outOfStock: number;
  notifications: StockNotification[];
}

interface NotificationResponse {
  success: boolean;
  data: NotificationData;
}

export function useNotifications(isOpen: boolean) {
  const [data, setData] =
    useState<NotificationData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let busy = false;
    let stopped = false;

    async function load() {
      if (!active || busy || stopped) return;

      busy = true;

      try {
        const response =
          await apiRequest<NotificationResponse>(
            "/api/notifications"
          );

        if (active) {
          setData(response.data);
          setError("");
        }
      } catch (err: unknown) {
        if (active) {
          setData(null);

          if (
            err instanceof ApiRequestError &&
            (err.status === 401 || err.status === 403)
          ) {
            stopped = true;
          }

          setError(
            err instanceof ApiRequestError &&
            err.status === 403
              ? "Notifications unavailable for your role."
              : "Unable to load notifications."
          );
        }
      } finally {
        busy = false;

        if (active) setLoading(false);
      }
    }

    void load();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 60000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isOpen]);

  return { data, loading, error };
}