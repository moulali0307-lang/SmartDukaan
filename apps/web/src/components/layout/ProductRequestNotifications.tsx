import { Link } from "react-router-dom";
import { PackagePlus } from "lucide-react";

import type {
  useProductRequestNotifications
} from "../../hooks/useProductRequestNotifications";

import "./Notifications.css";

interface Props {
  onClose: () => void;
  state: ReturnType<typeof useProductRequestNotifications>;
}

export default function ProductRequestNotifications({
  state, onClose
}: Props) {

  const { data, loading, error, enabled } = state;

  if (!enabled) return null;

  return (
    <section className="sd-request-notifications">

      <div className="sd-request-notifications-heading">
        <PackagePlus size={19} />

        <strong>Product Requests</strong>

        <span className="sd-request-count">
          {data?.total ?? 0}
        </span>
      </div>

      {loading && (
        <p role="status">
          Loading product requests...
        </p>
      )}

      {error && (
        <p role="alert">{error}</p>
      )}

      {!loading && !error && data?.total === 0 && (
        <p className="sd-request-notification-empty">
          No pending product requests.
        </p>
      )}

      {data && !error && (
        <div className="sd-request-notification-list">

          {data.notifications.map(item => (
            <article
              key={item.id}
              className="sd-request-notification-item"
            >
              <div className="sd-request-notification-icon">
                <PackagePlus size={21} />
              </div>

              <div className="sd-request-notification-content">

                <strong>{item.productName}</strong>

                <span className="sd-request-pending">
                  Pending approval
                </span>

                <small>
                  Barcode: {item.barcode}
                </small>

                <small>
                  Requested by: {item.requestedBy.name}
                </small>

                <small>
                  Role: {item.requestedBy.role}
                </small>

                <small>
                  {new Date(item.createdAt).toLocaleString()}
                </small>

                {item.notes && (
                  <small>Notes: {item.notes}</small>
                )}

              </div>
            </article>
          ))}

          {data.hasMore && (
            <small>
              Showing {data.notifications.length} of
              {" "}{data.total} pending requests.
            </small>
          )}

        </div>
      )}

      <Link
    to="/product-requests"
    className="sd-notification-view"
    onClick={onClose}
  >
    View Product Requests
  </Link>

</section>
  );
}
