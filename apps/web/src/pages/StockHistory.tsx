import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { apiRequest } from "../services/api";

interface Movement {
  id: string;
  type: string;
  quantity: string | number;
  previousStock: string | number;
  newStock: string | number;
  reason: string | null;
  reference: string | null;
  createdAt: string;
  product: {
    id: string;
    name: string;
    unit: string;
  };
  user: {
    name: string;
  };
}

interface HistoryResponse {
  success: boolean;
  data: Movement[];
}

export default function StockHistory({
  refresh,
}: {
  refresh: number;
}) {
  const [rows, setRows] = useState<Movement[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setRows([]);

    apiRequest<HistoryResponse>(
      "/api/inventory/history"
    )
      .then((response) => {
        if (active) setRows(response.data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load stock history"
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refresh]);

  const visible = rows.filter((row) => {
    const matchesType =
      filter === "ALL" || row.type === filter;

    const matchesSearch = [
      row.product.name,
      row.user.name,
      row.reason || "",
    ].some((value) =>
      value.toLowerCase().includes(
        search.trim().toLowerCase()
      )
    );

    return matchesType && matchesSearch;
  });

  return (
    <section className="sd-inventory-panel">
      <div className="sd-history-heading">
        <History size={23} />
        <h3>Stock Movement History</h3>
      </div>

      <p>Track inventory changes and staff activity.</p>

      <div className="sd-stock-toolbar">
        <div className="sd-stock-search">
          <input
            aria-label="Search movement history"
            placeholder="Search product, user or reason..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          aria-label="Movement type"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="ALL">All Movements</option>
          <option value="OPENING">Opening Stock</option>
          <option value="STOCK_IN">Stock In</option>
          <option value="STOCK_OUT">Stock Out</option>
          <option value="SALE">Sale</option>
          <option value="RETURN">Return</option>
          <option value="ADJUSTMENT">Adjustment</option>
        </select>
      </div>

      {loading ? (
        <p role="status">Loading stock history...</p>
      ) : error ? (
        <p className="sd-inventory-error" role="alert">
          {error}
        </p>
      ) : visible.length === 0 ? (
        <div className="sd-stock-empty">
          <History size={36} />
          <h4>No stock movements found</h4>
          <p>Recorded stock changes will appear here.</p>
        </div>
      ) : (
        <div className="sd-stock-table-wrap">
          <table className="sd-stock-table">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Product</th>
                <th>Movement</th>
                <th>Quantity</th>
                <th>Previous Stock</th>
                <th>New Stock</th>
                <th>Reason</th>
                <th>Updated By</th>
              </tr>
            </thead>

            <tbody>
              {visible.map((row) => {
                const difference =
                  Number(row.newStock) -
                  Number(row.previousStock);

                const color =
                  difference > 0
                    ? "positive"
                    : difference < 0
                      ? "negative"
                      : "neutral";

                return (
                  <tr key={row.id}>
                    <td>
                      {new Date(
                        row.createdAt
                      ).toLocaleString("en-IN")}
                    </td>

                    <td>
                      <strong>{row.product.name}</strong>
                    </td>

                    <td>
                      <span className={
                        "sd-history-badge " + color
                      }>
                        {row.type.replace(/_/g, " ")}
                      </span>
                    </td>

                    <td className={
                      "sd-history-quantity " + color
                    }>
                      {difference > 0
                        ? "+"
                        : difference < 0
                          ? "-"
                          : ""}
                      {Math.abs(Number(row.quantity))}
                      {" "}{row.product.unit}
                    </td>

                    <td>
                      {Number(row.previousStock)}
                      {" "}{row.product.unit}
                    </td>

                    <td>
                      <strong>
                        {Number(row.newStock)}
                        {" "}{row.product.unit}
                      </strong>
                    </td>

                    <td className="sd-history-reason">
                      {row.reason || "--"}
                    </td>

                    <td>{row.user.name}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && (
        <p className="sd-stock-count">
          Showing {visible.length} movements.
          Latest 100 records available.
        </p>
      )}
    </section>
  );
}