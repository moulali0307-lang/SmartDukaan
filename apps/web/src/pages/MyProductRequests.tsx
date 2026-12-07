import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  ClipboardList,
  RefreshCw,
  Clock,
  CircleCheck,
  CircleX
} from "lucide-react";

import { apiRequest, ApiRequestError } from "../services/api";
import "./ProductRequests.css";

type Status = "PENDING" | "APPROVED" | "REJECTED";
type Filter = "ALL" | Status;

interface ProductRequest {
  id: string;
  barcode: string;
  suggestedName: string | null;
  notes: string | null;
  status: Status;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: {
    id: string;
    name: string;
  } | null;
  product: {
    id: string;
    name: string;
    barcode: string | null;
    sellingPrice: string;
    isActive: boolean;
  } | null;
}

interface RequestResponse {
  success: boolean;
  data: {
    requests: ProductRequest[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

const filters: { value: Filter; label: string }[] = [
  { value: "ALL", label: "All Requests" },
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" }
];

export default function MyProductRequests() {

  const { userRole, storeId } = useOutletContext<{
    userRole: string;
    storeId?: string;
  }>();

  const allowed =
    Boolean(storeId) &&
    ["OWNER", "MANAGER", "CASHIER"].includes(userRole);

  const [status, setStatus] = useState<Filter>("ALL");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);

  const [data, setData] =
    useState<RequestResponse["data"] | null>(null);

  const [loadedKey, setLoadedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const queryKey =
    `${storeId}:${userRole}:${status}:${page}:${refresh}`;

  useEffect(() => {
    let active = true;
    let busy = false;
    let stopped = false;

    const pollingInterval = 60000;
    const controller = new AbortController();

    setData(null);
    setError("");
    setLoadedKey("");

    if (!allowed) {
      setLoading(false);
      return;
    }

    setLoading(true);

    async function loadRequests() {
      if (!active || busy || stopped) return;

      busy = true;

      try {
        const response = await apiRequest<RequestResponse>(
          "/api/product-requests/mine?status=" +
          encodeURIComponent(status) +
          "&page=" + page +
          "&limit=20",
          {
            signal: controller.signal,
            cache: "no-store"
          }
        );

        if (!active) return;

        if (
          !response.success ||
          !Array.isArray(response.data?.requests) ||
          !response.data?.pagination ||
          !Number.isInteger(
            response.data.pagination.totalPages
          ) ||
          response.data.pagination.totalPages < 1
        ) {
          throw new Error(
            "Invalid request history response."
          );
        }

        if (page > response.data.pagination.totalPages) {
          stopped = true;
          setPage(response.data.pagination.totalPages);
          return;
        }

        setData(response.data);
        setLoadedKey(queryKey);
        setError("");

      } catch (err: unknown) {
        if (!active || controller.signal.aborted) return;

        if (
          err instanceof ApiRequestError &&
          [401, 403, 409].includes(err.status)
        ) {
          stopped = true;
          setData(null);
          setLoadedKey("");
          setError(
            "Your session or permissions changed. " +
            "Please refresh or sign in again."
          );
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Unable to refresh your requests."
        );

      } finally {
        busy = false;

        if (active) {
          setLoading(false);
        }
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") {
        void loadRequests();
      }
    }

    void loadRequests();

    const timer = window.setInterval(
      refreshWhenVisible,
      pollingInterval
    );

    document.addEventListener(
      "visibilitychange",
      refreshWhenVisible
    );

    return () => {
      active = false;
      stopped = true;

      controller.abort();

      window.clearInterval(timer);

      document.removeEventListener(
        "visibilitychange",
        refreshWhenVisible
      );
    };

  }, [allowed, queryKey, status, page]);

  if (!userRole || !storeId) {
    return <p>Loading your account...</p>;
  }

  if (!allowed) {
    return (
      <p role="alert">
        You do not have permission to view product requests.
      </p>
    );
  }

  const visibleData =
    loadedKey === queryKey ? data : null;

  return (
    <section className="sd-product-requests">

      <div className="sd-pr-heading">

        <div>
          <h2>My Product Requests</h2>
          <p>
            Track your submitted requests. Automatically updates every 60 seconds while this page is visible.
          </p>
        </div>

        <button
          type="button"
          className="sd-pr-my-refresh"
          disabled={loading}
          onClick={() => setRefresh(value => value + 1)}
        >
          <RefreshCw size={17} />
          Refresh
        </button>

      </div>

      <div className="sd-pr-filters">

        {filters.map(filter => (
          <button
            type="button"
            key={filter.value}
            className={
              status === filter.value ? "active" : ""
            }
            aria-pressed={status === filter.value}
            onClick={() => {
              setStatus(filter.value);
              setPage(1);
            }}
          >
            {filter.label}
          </button>
        ))}

      </div>

      {loading && (
        <p role="status">Loading your requests...</p>
      )}

      {error && (
        <p className="sd-pr-error" role="alert">
          {error}
        </p>
      )}

      {visibleData?.requests.length === 0 && (
        <div className="sd-pr-my-empty">
          <ClipboardList size={42} />
          <h3>No requests found</h3>
          <p>
            Your submitted product requests will appear here.
          </p>
        </div>
      )}

      {visibleData && visibleData.requests.length > 0 && (
        <>
          <p>
            {visibleData.pagination.total} matching requests
          </p>

          <div className="sd-pr-list">

            {visibleData.requests.map(request => {

              const StatusIcon =
                request.status === "APPROVED"
                  ? CircleCheck
                  : request.status === "REJECTED"
                    ? CircleX
                    : Clock;

              return (
                <article
                  className="sd-pr-card"
                  key={request.id}
                >

                  <div className="sd-pr-card-top">
                    <h3>
                      {request.product?.name ||
                        request.suggestedName ||
                        "Unknown product"}
                    </h3>

                    <span
                      className={
                        "sd-pr-my-status " +
                        request.status.toLowerCase()
                      }
                    >
                      <StatusIcon size={15} />
                      {request.status}
                    </span>
                  </div>

                  <div className="sd-pr-my-details">

                    <p>
                      <strong>Barcode:</strong>{" "}
                      {request.barcode}
                    </p>

                    <p>
                      <strong>Submitted:</strong>{" "}
                      {new Date(
                        request.createdAt
                      ).toLocaleString()}
                    </p>

                    {request.notes && (
                      <p>
                        <strong>Notes:</strong>{" "}
                        {request.notes}
                      </p>
                    )}

                    {request.reviewedBy && (
                      <p>
                        <strong>Reviewed by:</strong>{" "}
                        {request.reviewedBy.name}
                      </p>
                    )}

                    {request.reviewedAt && (
                      <p>
                        <strong>Reviewed:</strong>{" "}
                        {new Date(
                          request.reviewedAt
                        ).toLocaleString()}
                      </p>
                    )}

                  </div>

                  <div
                    className={
                      "sd-pr-my-message " +
                      request.status.toLowerCase()
                    }
                  >

                    {request.status === "PENDING" && (
                      "Waiting for owner approval."
                    )}

                    {request.status === "APPROVED" && (
                      request.product?.isActive
                        ? "Product registered. Scan it in Billing / POS to check availability."
                        : "Request approved, but the product is currently unavailable."
                    )}

                    {request.status === "REJECTED" && (
                      <>
                        <strong>Rejection reason:</strong>
                        <p>
                          {request.rejectionReason ||
                            "No reason available."}
                        </p>
                      </>
                    )}

                  </div>

                </article>
              );
            })}

          </div>

          <div className="sd-pr-my-pagination">

            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => setPage(value => value - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} of{" "}
              {visibleData.pagination.totalPages}
            </span>

            <button
              type="button"
              disabled={
                loading ||
                page >= visibleData.pagination.totalPages
              }
              onClick={() => setPage(value => value + 1)}
            >
              Next
            </button>

          </div>
        </>
      )}

    </section>
  );
}
