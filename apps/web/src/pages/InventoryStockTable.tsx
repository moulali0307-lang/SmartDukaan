import StockAdjustmentForm from "./StockAdjustmentForm";
import StockMovementForm from "./StockMovementForm";
import { useEffect, useState } from "react";
import { Search, Package } from "lucide-react";
import { apiRequest } from "../services/api";

interface StockProduct {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  stock: string | number;
  minStock: string | number;
  purchasePrice: string | number;
  sellingPrice: string | number;
  stockValue: string;
  unit: string;
  status: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

interface StockResponse {
  success: boolean;
  data: StockProduct[];
}

function money(value: string | number) {
  return Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });
}

export default function InventoryStockTable({
  refresh, onStockChanged,
}: {
  refresh: number; onStockChanged: () => void;
}) {
  const [movement, setMovement] = useState<{
    product: StockProduct;
    type: "STOCK_IN" | "STOCK_OUT";
  } | null>(null);

  const [adjustment, setAdjustment] =
    useState<StockProduct | null>(null);

const [products, setProducts] = useState<StockProduct[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setProducts([]);

    const timer = window.setTimeout(async () => {
      try {
        const response = await apiRequest<StockResponse>(
          "/api/inventory/products?search=" +
            encodeURIComponent(search.trim())
        );

        if (active) setProducts(response.data);
      } catch (err: unknown) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load stock"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, refresh]);

  const visibleProducts = products.filter(
    (product) => filter === "ALL" || product.status === filter
  );

  return (
    <div className="sd-inventory-panel">
            {movement && (
        <StockMovementForm
          product={movement.product}
          type={movement.type}
          onClose={() => {
            setMovement(null);
            onStockChanged();
          }}
          onSuccess={() => {
            setMovement(null);
            onStockChanged();
          }}
        />
      )}
{adjustment && (
        <StockAdjustmentForm
          product={adjustment}
          onClose={() => {
            setAdjustment(null);
            onStockChanged();
          }}
          onSuccess={() => {
            setAdjustment(null);
            onStockChanged();
          }}
        />
      )}

<h3>Stock Management</h3>
      <p>View available stock and product valuation.</p>

      <div className="sd-stock-toolbar">
        <div className="sd-stock-search">
          <Search size={18} />
          <input
            aria-label="Search inventory"
            placeholder="Search product, SKU or barcode..."
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          aria-label="Stock status"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="ALL">All Products</option>
          <option value="IN_STOCK">In Stock</option>
          <option value="LOW_STOCK">Low Stock</option>
          <option value="OUT_OF_STOCK">Out of Stock</option>
        </select>
      </div>

      {loading ? (
        <p role="status">Loading stock...</p>
      ) : error ? (
        <p className="sd-inventory-error" role="alert">
          {error}
        </p>
      ) : visibleProducts.length === 0 ? (
        <div className="sd-stock-empty">
          <Package size={36} />
          <h4>No products found</h4>
          <p>Try changing your search or filter.</p>
        </div>
      ) : (
        <div className="sd-stock-table-wrap">
          <table className="sd-stock-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Barcode</th>
                <th>Available Stock</th>
                <th>Minimum Stock</th>
                <th>Purchase Price</th>
                <th>Selling Price</th>
                <th>Stock Value</th>
                <th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((product) => (
                <tr key={product.id}>
                  <td>
                    <strong>{product.name}</strong>
                    <small>{product.sku || "No SKU"}</small>
                  </td>
                  <td>{product.barcode || "--"}</td>
                  <td>
                    {Number(product.stock)} {product.unit}
                  </td>
                  <td>
                    {Number(product.minStock)} {product.unit}
                  </td>
                  <td>{money(product.purchasePrice)}</td>
                  <td>{money(product.sellingPrice)}</td>
                  <td>{money(product.stockValue)}</td>
                  <td>
                    <span className={
                      "sd-stock-status " +
                      product.status.toLowerCase()
                    }>
                      {product.status === "IN_STOCK"
                        ? "In Stock"
                        : product.status === "LOW_STOCK"
                          ? "Low Stock"
                          : "Out of Stock"}
                    </span>
                  </td>
                  <td>
                    <div className="sd-stock-actions">
                      <button
                        type="button"
                        className="sd-stock-adjust"
                        onClick={() => setAdjustment(product)}
                      >
                        Adjust Stock
                      </button>

                      <button
                        className="sd-stock-in"
                        onClick={() => setMovement({
                          product,
                          type: "STOCK_IN",
                        })}
                      >
                        + Stock In
                      </button>

                      <button
                        className="sd-stock-out"
                        disabled={Number(product.stock) <= 0}
                        onClick={() => setMovement({
                          product,
                          type: "STOCK_OUT",
                        })}
                      >
                        - Stock Out
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && (
        <p className="sd-stock-count">
          Showing {visibleProducts.length} products.
          Maximum 100 per search.
        </p>
      )}
    </div>
  );
}