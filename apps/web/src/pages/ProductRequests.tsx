import ProductRequestRejection from "./ProductRequestRejection";
import ProductRequestApproval from "./ProductRequestApproval";
import ProductRequestSummary from "./ProductRequestSummary";
import { useEffect, useState } from "react";
import { ClipboardList, RefreshCw } from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { apiRequest } from "../services/api";
import "./ProductRequests.css";

type RequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED";

type RequestFilter = "ALL" | RequestStatus;

interface ProductRequest {
  id: string;
  barcode: string;
  suggestedName: string | null;
  notes: string | null;
  status: RequestStatus;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  requestedBy: {
    id: string;
    name: string;
    role: string;
  };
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

const filters: RequestFilter[] = [
  "ALL",
  "PENDING",
  "APPROVED",
  "REJECTED"
];

export default function ProductRequests() {

  const { userRole, storeId } = useOutletContext<{
    userRole: string;
    storeId?: string;
  }>();

  const allowed =
    userRole === "OWNER" && Boolean(storeId);

  const [status, setStatus] =
    useState<RequestFilter>("PENDING");

  const [page, setPage] = useState(1);

  const [approval, setApproval] = useState<{
    request: ProductRequest;
    storeId: string;
  } | null>(null);

  const [success, setSuccess] = useState("");

  const [rejection, setRejection] = useState<{
    request: ProductRequest;
    storeId: string;
  } | null>(null);

  const activeRejection =
    allowed && rejection?.storeId === storeId
      ? rejection
      : null;

  const activeApproval =
    allowed && approval?.storeId === storeId
      ? approval
      : null;
  const [refresh, setRefresh] = useState(0);

  const [data, setData] =
    useState<RequestResponse["data"] | null>(null);

  const [loadedStore, setLoadedStore] =
    useState<string | undefined>();

  const [loadedQuery, setLoadedQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const queryKey = `${status}:${page}:${refresh}`;

  useEffect(() => {

    let active = true;

    setData(null);
    setError("");
    setLoadedStore(undefined);
    setLoadedQuery("");

    if (!allowed) {
      setLoading(false);
      return;
    }

    setLoading(true);

    async function load() {
      try {

        const response =
          await apiRequest<RequestResponse>(
            "/api/product-requests?status=" +
            encodeURIComponent(status) +
            "&page=" + page +
            "&limit=20"
          );

        if (!active) return;

        if (
          !response.success ||
          !response.data ||
          !Array.isArray(response.data.requests) ||
          !response.data.pagination
        ) {
          throw new Error("Invalid request response.");
        }

        if (page > response.data.pagination.totalPages) {
          setPage(
            Math.max(1, response.data.pagination.totalPages)
          );
          return;
        }

        setData(response.data);
        setLoadedStore(storeId);
        setLoadedQuery(queryKey);

      } catch (err: unknown) {

        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load product requests."
        );

      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };

  }, [allowed, storeId, status, page, queryKey]);

  if (!userRole || !storeId) {
    return <p role="status">Loading store profile...</p>;
  }

  if (!allowed) {
    return (
      <p role="alert">
        Only store owners can review product requests.
      </p>
    );
  }

  const visibleData =
    loadedStore === storeId &&
    loadedQuery === queryKey
      ? data
      : null;

  return (
    <section className="sd-product-requests">

      {activeRejection && (
        <ProductRequestRejection
          key={activeRejection.request.id}
          request={activeRejection.request}
          onClose={() => {
            setRejection(null);
            setRefresh(value => value + 1);
          }}
          onRejected={() => {
            setRejection(null);
            setSuccess(
              "Product request rejected successfully."
            );
            setRefresh(value => value + 1);
          }}
        />
      )}

      {activeApproval && (
        <ProductRequestApproval
          key={activeApproval.request.id}
          request={activeApproval.request}
          onClose={() => {
            setApproval(null);
            setRefresh(value => value + 1);
          }}
          onApproved={() => {
            setApproval(null);
            setSuccess(
              "Product approved and registered successfully."
            );
            setRefresh(value => value + 1);
          }}
        />
      )}

      {success && (
        <div className="sd-pr-success" role="status">
          {success}
        </div>
      )}

      <div className="sd-pr-heading">

        <div>
          <h2>Product Registration Requests</h2>
          <p>Review requests submitted by your team.</p>
        </div>

        <button
          type="button"
          className="sd-pr-refresh"
          disabled={loading}
          onClick={() => setRefresh(value => value + 1)}
        >
          <RefreshCw size={17} />
          Refresh
        </button>

      </div>

      <ProductRequestSummary
        storeId={storeId}
        refresh={refresh}
      />

      <div className="sd-pr-filters">

        {filters.map(filter => (
          <button
            key={filter}
            type="button"
            aria-pressed={status === filter}
            className={status === filter ? "active" : ""}
            onClick={() => {
              setStatus(filter);
              setPage(1);
            }}
          >
            {filter}
          </button>
        ))}

      </div>

      {loading && (
        <p role="status">Loading product requests...</p>
      )}

      {error && (
        <p className="sd-pr-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error &&
        visibleData?.requests.length === 0 && (
          <div className="sd-pr-empty">
            <ClipboardList size={42} />
            <h3>No product requests</h3>
            <p>No requests match the selected filter.</p>
          </div>
      )}

      {visibleData && (
        <>
          <p className="sd-pr-total">
            {visibleData.pagination.total} matching requests
          </p>

          <div className="sd-pr-list">

            {visibleData.requests.map(request => (
              <article
                className="sd-pr-card"
                key={request.id}
              >

                <div className="sd-pr-card-top">

                  <h3>
                    {request.suggestedName || "Unknown product"}
                  </h3>

                  <span className={
                    "sd-pr-status " +
                    request.status.toLowerCase()
                  }>
                    {request.status}
                  </span>

                </div>

                <div className="sd-pr-details">

                  <div>
                    <small>Barcode</small>
                    <strong>{request.barcode}</strong>
                  </div>

                  <div>
                    <small>Requested by</small>
                    <strong>{request.requestedBy.name}</strong>
                  </div>

                  <div>
                    <small>Role</small>
                    <strong>{request.requestedBy.role}</strong>
                  </div>

                  <div>
                    <small>Requested on</small>
                    <strong>
                      {new Date(request.createdAt).toLocaleString()}
                    </strong>
                  </div>

                </div>

                {request.notes && (
                  <p>Notes: {request.notes}</p>
                )}

                {request.rejectionReason && (
                  <p>
                    Rejection reason: {request.rejectionReason}
                  </p>
                )}

                {request.reviewedBy && (
                  <p>
                    Reviewed by: {request.reviewedBy.name}
                  </p>
                )}

                {request.product && (
                  <p>
                    Registered product: {request.product.name}
                  </p>
                )}

              {request.status === "PENDING" && (
                  <div className="sd-pr-card-actions">

                    <button
                      type="button"
                      className="sd-pr-reject-button"
                      disabled={
                        loading ||
                        activeApproval !== null ||
                        activeRejection !== null
                      }
                      onClick={() => {
                        if (
                          !allowed ||
                          !storeId ||
                          activeApproval ||
                          activeRejection
                        ) return;

                        setSuccess("");

                        setRejection({
                          request,
                          storeId
                        });
                      }}
                    >
                      Reject
                    </button>

                    <button
                      type="button"
                      className="sd-pr-approve-button"
                      disabled={
                        loading ||
                        activeApproval !== null ||
                        activeRejection !== null
                      }
                      onClick={() => {
                        if (
                          !allowed ||
                          !storeId ||
                          activeApproval ||
                          activeRejection
                        ) return;

                        setSuccess("");

                        setApproval({
                          request,
                          storeId
                        });
                      }}
                    >
                      Approve Product
                    </button>

                  </div>
                )}

              </article>
            ))}

          </div>

          <div className="sd-pr-pagination">

            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage(value => value - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} of {visibleData.pagination.totalPages}
            </span>

            <button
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
