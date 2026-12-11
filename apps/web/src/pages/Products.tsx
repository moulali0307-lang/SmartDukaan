import { useStoreCurrency } from "../context/StoreCurrencyContext";
import IndustryProductManager from "../components/products/IndustryProductManager";
import "./PremiumCatalog.css";
import ProductImage from "../components/products/ProductImage";
import ProductExcelExportButton from "../components/products/ProductExcelExportButton";
import ProductExcelImportDialog from "../components/products/ProductExcelImportDialog";
import { Upload } from "lucide-react";
import ProductExcelTemplateButton from "../components/products/ProductExcelTemplateButton";
import BarcodePrintDialog from "../components/products/BarcodePrintDialog";
import BarcodePreview from "../components/products/BarcodePreview";
import GenerateBarcodeButton from "../components/products/GenerateBarcodeButton";
import { useOutletContext } from "react-router-dom";
import BarcodeScanner from "../components/scanner/BarcodeScanner";
import CategoryFilter from "../components/products/CategoryFilter";
import CategoryManagement from "./CategoryManagement";
import ProductStatusButton from "./ProductStatusButton";
import ProductEditForm from "./ProductEditForm";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Package, Plus, Search, X } from "lucide-react";
import { apiRequest } from "../services/api";
import "./Products.css";
import "./PremiumProducts.css";
import CategorySelect from "../components/products/CategorySelect";

interface Product {
  imageUrl?: string | null;
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  purchasePrice: string | number;
  sellingPrice: string | number;
  stock: string | number;
  minStock: string | number;
  unit: string;
  isActive: boolean;
  categoryId?: string | null;
  category?: { id: string; name: string; isActive: boolean } | null;
}

interface ProductResponse {
  success: boolean;
  data: Product[];
  summary: {
    totalProducts: number;
    activeProducts: number;
    inactiveProducts: number;
  };
  pagination: {
    page: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

const initialForm = {
  name: "",
  sku: "",
  barcode: "",
  description: "",
  purchasePrice: "",
  sellingPrice: "",
  stock: "0",
  minStock: "0",
  unit: "pcs"
};

export default function Products() {
  const { money, currency } = useStoreCurrency();
  const { userRole, storeName, businessTypeCode } = useOutletContext<{ userRole: string; storeName?: string; businessTypeCode?: string }>();
  const [products, setProducts] = useState<Product[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [printingProduct, setPrintingProduct] = useState<Product | null>(null);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [refresh, setRefresh] = useState(0);
  const submitLock = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [status, setStatus] =
    useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [page, setPage] = useState(1);
  const [categoryFilter, setCategoryFilter] =
    useState<string>("ALL");

  const [summary, setSummary] =
    useState<ProductResponse["summary"] | null>(null);

  const [pagination, setPagination] =
    useState<ProductResponse["pagination"] | null>(null);


  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const timer = window.setTimeout(async () => {
      try {
        const response = await apiRequest<ProductResponse>(
          "/api/products/manage?search=" +
          encodeURIComponent(search.trim()) +
          "&status=" + status +
          "&page=" + page +
          "&category=" + encodeURIComponent(categoryFilter) +
          "&limit=50"
        );

        if (!response.success || !Array.isArray(response.data) || !response.summary || !response.pagination) {
          throw new Error("Invalid product response");
        }
        if (active) {
          setSummary(response.summary);
          setPagination(response.pagination);

          if (
            page > 1 &&
            page > Math.max(1, response.pagination.totalPages)
          ) {
            setProducts([]);
            setPage(Math.max(1, response.pagination.totalPages));
          } else {
            setProducts(response.data);
          }
        }
      } catch (err) {
        if (active) {
          setProducts([]);
          setSummary(null);
          setPagination(null);
          setError(err instanceof Error
            ? err.message
            : "Unable to load products.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, refresh, status, page, categoryFilter]);

  function update(key: keyof typeof initialForm, value: string) {
    setForm(previous => ({ ...previous, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitLock.current || blocked) return;
    const validNumber = (value: string, places: number, max: number) =>
      new RegExp("^\\d+(\\.\\d{1," + places + "})?$").test(value) &&
      Number.isFinite(Number(value)) && Number(value) <= max;
    if (form.name.trim().length < 2 || form.name.trim().length > 150 ||
        form.sku.trim().length > 100 || form.barcode.trim().length > 100 ||
        form.description.trim().length > 500 ||
        !validNumber(form.purchasePrice, 2, 9999999999.99) ||
        !validNumber(form.sellingPrice, 2, 9999999999.99) ||
        !validNumber(form.stock, 3, 999999999.999) ||
        !validNumber(form.minStock, 3, 999999999.999)) {
      setFormError("Check product details, prices and stock quantities.");
      return;
    }
    if (["pcs", "dozen"].includes(form.unit) &&
        (!Number.isInteger(Number(form.stock)) || !Number.isInteger(Number(form.minStock)))) {
      setFormError("Pieces and dozens require whole stock quantities.");
      return;
    }
    if (Number(form.sellingPrice) < Number(form.purchasePrice) &&
        !window.confirm("Selling price is below purchase price. Continue?")) return;
    submitLock.current = true;

    setSaving(true);
    setFormError("");
    setSuccess("");

    try {
      const response = await apiRequest<{ success: boolean }>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          categoryId,
          sku: form.sku.trim() || null,
          barcode: form.barcode.trim() || null,
          description: form.description.trim() || null,
          purchasePrice: Number(form.purchasePrice),
          sellingPrice: Number(form.sellingPrice),
          stock: Number(form.stock),
          minStock: Number(form.minStock),
          unit: form.unit
        })
      });

      if (!response.success) throw new Error("Product creation not confirmed");
      setSuccess("Product added successfully.");
      setCategoryId(null);
      setForm(initialForm);
      setShowScanner(false), setShowForm(false);
      setSearch("");
      setCategoryFilter("ALL");
      setStatus("ALL");
      setPage(1);
      setRefresh(value => value + 1);
    } catch (err) {
      setBlocked(true);
      setFormError((err instanceof Error ? err.message : "Unable to add product.") + " Close this form and verify the product list before retrying.");
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  function field(
    label: string,
    key: keyof typeof initialForm,
    type = "text",
    required = false,
    step = "0.01"
  ) {
    return (
      <label className="sd-product-field">
        <span>{label}</span>
        <input
          type={type}
          value={form[key]}
          required={required}
          disabled={saving || blocked}
          maxLength={type === "text" ? (key === "name" ? 150 : key === "description" ? 500 : 100) : undefined}
          min={type === "number" ? 0 : undefined}
          step={type === "number" ? step : undefined}
          onChange={event => update(key, event.target.value)}
        />
      </label>
    );
  }

  return (
    <section className="sd-products-page">
      <div className="sd-products-heading">
        <div>
          <h2>Products Management</h2>
          <p>Manage products, prices and available stock.</p>
        </div>

        <div className="sd-products-heading-actions">
          {userRole === "OWNER" && (
            <ProductExcelExportButton
              disabled={
                showForm ||
                showCategories ||
                saving ||
                editingProduct !== null ||
                printingProduct !== null ||
                showExcelImport
              }
            />
          )}
          {userRole === "OWNER" && (
            <button
              type="button"
              className="sd-excel-import-button"
              disabled={
                showForm ||
                showCategories ||
                saving ||
                editingProduct !== null ||
                printingProduct !== null ||
                showExcelImport
              }
              onClick={() => setShowExcelImport(true)}
            >
              <Upload size={17} />
              Import Excel
            </button>
          )}
          {userRole === "OWNER" && (
            <ProductExcelTemplateButton
              disabled={
                showForm ||
                showCategories ||
                saving ||
                editingProduct !== null ||
                printingProduct !== null
              }
            />
          )}
  <button
    type="button"
    className="sd-manage-categories-btn"
    disabled={showForm || showCategories || saving || editingProduct !== null}
    onClick={() => setShowCategories(true)}
  >
    Manage Categories
  </button>
<button
          type="button" className="sd-product-primary" disabled={showForm || showCategories || saving || editingProduct !== null}
          onClick={() => {
            setForm(initialForm);
            setCategoryId(null);
            setBlocked(false);
            setFormError("");
            setSuccess("");
            setShowForm(true);
          }}
        >
          <Plus size={18} /> Add Product
        </button>
</div>
      </div>

      {success && (
        <p role="status" className="sd-product-success">
          {success}
        </p>
      )}

      {summary && !error && !loading && (
        <div className="sd-product-summary">
          <div className="sd-product-summary-card total">
            <Package size={24} />
            <p>Total Products</p>
            <strong>{summary.totalProducts}</strong>
          </div>

          <div className="sd-product-summary-card active">
            <Package size={24} />
            <p>Active Products</p>
            <strong>{summary.activeProducts}</strong>
          </div>

          <div className="sd-product-summary-card inactive">
            <Package size={24} />
            <p>Inactive Products</p>
            <strong>{summary.inactiveProducts}</strong>
          </div>
        </div>
      )}

      <div className="sd-products-panel">
        <div className="sd-products-search">
          <Search size={20} />
          <input
            aria-label="Search products"
            placeholder="Search product, SKU or barcode..."
            value={search}
            maxLength={100}
            onChange={event => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>

        <CategoryFilter
          value={categoryFilter}
          refresh={refresh}
          disabled={saving}
          onChange={(value) => {
            setCategoryFilter(value);
            setPage(1);
          }}
        />

        <div className="sd-product-filters">
          {(["ALL", "ACTIVE", "INACTIVE"] as const).map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              className={status === value ? "selected" : ""}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
            >
              {value === "ALL"
                ? "All Products"
                : value === "ACTIVE"
                  ? "Active"
                  : "Inactive"}
            </button>
          ))}

          <button
            type="button"
            disabled={loading}
            onClick={() => setRefresh(value => value + 1)}
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p>Loading products...</p>
        ) : error ? (
          <p role="alert" className="sd-product-error">{error}</p>
        ) : products.length === 0 ? (
          <div className="sd-products-empty">
            <Package size={48} />
            <h3>No products found</h3>
            <p>Add a product or change your search.</p>
          </div>
        ) : (
          <div className="sd-products-table-wrap">
            <table className="sd-products-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Barcode</th>
                  <th>Purchase Price</th>
                  <th>Selling Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map(product => (
                  <tr key={product.id}>
                    <td>
                      <div className="sd-product-name-with-photo">
          <ProductImage
            imageUrl={product.imageUrl ?? null}
            name={product.name}
            className="sd-table-product-photo"
          />
          <div>
            <strong>{product.name}</strong>
          </div>
        </div>
                      <small>{product.sku || "-"}</small>
                    </td>
                    <td>{product.category?.name ?? (product.categoryId ? "Category unavailable" : "Uncategorized")}</td>
                    <td>{product.barcode || "-"}</td>
                    <td>{money(product.purchasePrice)}</td>
                    <td>{money(product.sellingPrice)}</td>
                    <td>{product.stock} {product.unit}</td>
                    <td>
                      {!product.isActive ? (
                        <span className="sd-product-inactive">
                          Inactive
                        </span>
                      ) : Number(product.stock) === 0 ? (
                        <span className="sd-stock-low">Out of stock</span>
                      ) : Number(product.stock) <= Number(product.minStock) ? (
                        <span className="sd-stock-low">Low stock</span>
                      ) : (
                        <span className="sd-stock-good">In stock</span>
                      )}
                    </td>

<td><div className="sd-product-row-actions">
  {userRole === "OWNER" &&
    businessTypeCode &&
    businessTypeCode !== "LOADING" &&
    !showForm &&
    !showCategories &&
    !editingProduct &&
    !printingProduct &&
    !showExcelImport &&
    !saving &&
    !blocked && (
      <IndustryProductManager
        key={`${product.id}-${businessTypeCode}`}
        product={product}
        businessTypeCode={businessTypeCode}
      />
    )}
  <button
    type="button"
    className="sd-product-edit-btn"
    disabled={!product.isActive || showForm || showCategories || saving || editingProduct !== null}
    onClick={() => {
      setSuccess("");
      setEditingProduct(product);
    }}
  >
    Edit
  </button>
{userRole === "OWNER" && product.barcode && product.isActive && (
  <button
    type="button"
    className="sd-product-print-btn"
    disabled={
      showForm ||
      showCategories ||
      saving ||
      editingProduct !== null ||
      printingProduct !== null
    }
    onClick={() => setPrintingProduct(product)}
  >
    Print Barcode
  </button>
)}

{!showForm && !showCategories && !editingProduct && <ProductStatusButton
  key={`${product.id}-${product.isActive}-${refresh}`}
  product={product}
  onChanged={() => {
    setSuccess("Product status updated successfully.");
    setRefresh(value => value + 1);
  }}
/>}
</div>
</td>
</tr>
                ))}
              </tbody>
            </table>
            {pagination && (
              <div className="sd-product-pagination">
                <span>
                  {pagination.total} products |
                  Page {page} of {Math.max(1, pagination.totalPages)}
                </span>

                <button
                  type="button"
                  disabled={!pagination.hasPreviousPage || loading}
                  onClick={() => setPage(value => Math.max(1, value - 1))}
                >
                  Previous
                </button>

                <button
                  type="button"
                  disabled={!pagination.hasNextPage || loading}
                  onClick={() => setPage(value => value + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showExcelImport && userRole === "OWNER" && (
        <ProductExcelImportDialog
          onClose={() => setShowExcelImport(false)}
        />
      )}

      {printingProduct && printingProduct.barcode && userRole === "OWNER" && (
  <BarcodePrintDialog
    key={printingProduct.id}
    shopName={storeName || "Mana Business"}
    productName={printingProduct.name}
    barcode={printingProduct.barcode}
    sellingPrice={printingProduct.sellingPrice}
    currency={currency}
    onClose={() => setPrintingProduct(null)}
  />
)}

      {editingProduct && (
  <ProductEditForm
    key={editingProduct.id}
    product={editingProduct}
    canManagePhoto={userRole === "OWNER"}
    onClose={() => {
      setEditingProduct(null);
      setRefresh(value => value + 1);
    }}
    onSuccess={() => {
      setEditingProduct(null);
      setSuccess("Product updated successfully.");
      setRefresh(value => value + 1);
    }}
  />
)}

      {showCategories && (
  <CategoryManagement
    onClose={() => {
      setShowCategories(false);
      setRefresh(value => value + 1);
    }}
  />
)}

      {showForm && showScanner && (
        <BarcodeScanner
          onScan={(barcode) => {
            update("barcode", barcode);
            setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}

      {showForm && (
        <div className="sd-product-overlay">
          <section
            className="sd-product-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
          >
            <div className="sd-product-modal-header">
              <h2 id="product-form-title">Add New Product</h2>
              <button
                type="button"
                aria-label="Close"
                disabled={saving}
                onClick={() => {
                  setShowScanner(false);
                  setShowForm(false);
                }}
              >
                <X size={22} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="sd-product-form-grid">
                {field("Product Name", "name", "text", true)}
                <CategorySelect value={categoryId} onChange={setCategoryId} disabled={saving || blocked} />
                {field("SKU", "sku")}
                <div className="sd-product-barcode-field">
                  {field("Barcode", "barcode")}

                  {userRole === "OWNER" &&
                    !saving &&
                    !blocked &&
                    !showScanner && (
                      <GenerateBarcodeButton
                        value={form.barcode}
                        onGenerated={(barcode) => {
                          setForm(previous =>
                            previous.barcode.trim()
                              ? previous
                              : { ...previous, barcode }
                          );
                        }}
                      />
                  )}

                  <button
                    type="button"
                    className="sd-product-scan-btn"
                    disabled={saving}
                    onClick={() => setShowScanner(true)}
                  >
                    Scan Barcode
                  </button>
                </div>

                {/^SD-[A-F0-9]{16}$/.test(form.barcode.trim()) && (
                  <BarcodePreview barcode={form.barcode} />
                )}

                {field("Description", "description")}
                {field(`Purchase Price (${currency})`, "purchasePrice", "number", true)}
                {field(`Selling Price (${currency})`, "sellingPrice", "number", true)}
                {field("Opening Stock", "stock", "number", true, "0.001")}
                {field("Minimum Stock", "minStock", "number", true, "0.001")}

                <label className="sd-product-field">
                  <span>Unit</span>
                  <select
                    disabled={saving || blocked}
                    value={form.unit}
                    onChange={event => update("unit", event.target.value)}
                  >
                    <option value="pcs">Pieces</option>
                    <option value="kg">Kilograms</option>
                    <option value="g">Grams</option>
                    <option value="ltr">Litres</option>
                    <option value="ml">Millilitres</option>
                    <option value="dozen">Dozen</option>
                  </select>
                </label>
              </div>

              {formError && (
                <p role="alert" className="sd-product-error">
                  {formError}
                </p>
              )}

              <div className="sd-product-form-actions">
                <button
                  type="button"
                  className="sd-product-secondary"
                  disabled={saving}
                  onClick={() => {
                  setShowScanner(false);
                  setShowForm(false);
                }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="sd-product-primary"
                  disabled={saving || blocked}
                >
                  {saving ? "Saving..." : "Save Product"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
