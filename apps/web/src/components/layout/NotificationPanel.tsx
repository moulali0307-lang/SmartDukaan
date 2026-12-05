import {
  Bell,
  TriangleAlert,
  PackageX,
} from "lucide-react";

import { Link } from "react-router-dom";
import type { useNotifications } from "../../hooks/useNotifications";
import "./Notifications.css";

interface Props {
  state: ReturnType<typeof useNotifications>;
  onClose: () => void;
}

export default function NotificationPanel({
  state,
  onClose,
}: Props) {
  const { data, loading, error } = state;

  if (loading) {
    return <p role="status">Loading notifications...</p>;
  }

  if (error) {
    return <p role="alert">{error}</p>;
  }

  if (!data || data.total === 0) {
    return (
      <div className="sd-notification-empty">
        <Bell size={32} />
        <strong>No active stock alerts</strong>
        <p>You are all caught up.</p>
      </div>
    );
  }

  return (
    <div className="sd-notification-panel">
      <div className="sd-notification-summary">
        <strong>{data.total} active stock alerts</strong>

        <small>
          {data.lowStock} low stock
          {" | "}
          {data.outOfStock} out of stock
        </small>
      </div>

      <div className="sd-notification-list">
        {data.notifications.map((item) => {
          const out = item.type === "OUT_OF_STOCK";
          const Icon = out ? PackageX : TriangleAlert;

          return (
            <Link
              key={item.id}
              to="/inventory"
              onClick={onClose}
              className="sd-notification-item"
            >
              <div className={
                "sd-notification-icon " +
                (out ? "out" : "low")
              }>
                <Icon size={21} />
              </div>

              <div className="sd-notification-content">
                <strong>{item.productName}</strong>

                <span className={
                  out ? "sd-alert-out" : "sd-alert-low"
                }>
                  {out ? "Out of stock" : "Low stock alert"}
                </span>

                <small>
                  Available: {item.stock} {item.unit}
                </small>

                <small>
                  Minimum: {item.minStock} {item.unit}
                </small>
              </div>
            </Link>
          );
        })}
      </div>

      {data.total > data.notifications.length && (
        <small>
          Showing {data.notifications.length} of
          {" "}{data.total} alerts.
        </small>
      )}

      <Link
        to="/inventory"
        onClick={onClose}
        className="sd-notification-view"
      >
        View Inventory
      </Link>
    </div>
  );
}