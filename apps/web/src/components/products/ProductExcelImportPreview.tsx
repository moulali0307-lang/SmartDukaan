import { useState } from "react";

import type {
  ProductImportValidation
} from "../../utils/productExcelImportValidation";

import "./ProductExcelImportPreview.css";

interface Props {
  validation: ProductImportValidation;
}

type Filter = "ALL" | "VALID" | "INVALID" | "WARNING";

const PAGE_SIZE = 25;

export default function ProductExcelImportPreview({
  validation,
}: Props) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(1);

  const filtered = validation.rows.filter(result => {
    if (filter === "VALID") return result.valid;
    if (filter === "INVALID") return !result.valid;
    if (filter === "WARNING") {
      return result.warnings.length > 0;
    }
    return true;
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);

  const visibleRows = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const filters: { value: Filter; label: string }[] = [
    { value: "ALL", label: "All Products" },
    { value: "VALID", label: "Valid" },
    { value: "INVALID", label: "Invalid" },
    { value: "WARNING", label: "Warnings" },
  ];

  return (
    <section className="sd-excel-preview">
      <header>
        <h3>Product Import Preview</h3>
        <p>Review product details before importing.</p>
      </header>

      <div className="sd-excel-preview-filters">
        {filters.map(item => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            className={
              filter === item.value ? "active" : ""
            }
            onClick={() => {
              setFilter(item.value);
              setPage(1);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        className="sd-excel-preview-scroll"
        tabIndex={0}
        aria-label="Product import preview table"
      >
        <table className="sd-excel-preview-table">
          <thead>
            <tr>
              <th>Row</th>
              <th>Product Name</th>
              <th>Category</th>
              <th>SKU</th>
              <th>Barcode</th>
              <th>Purchase Price</th>
              <th>Selling Price</th>
              <th>Opening Stock</th>
              <th>Minimum Stock</th>
              <th>Unit</th>
              <th>Validation</th>
            </tr>
          </thead>

          <tbody>
            {visibleRows.map(result => {
              const row = result.row;

              return (
                <tr key={row.rowNumber}>
                  <td>{row.rowNumber}</td>
                  <td>{row.name || "-"}</td>
                  <td>{row.category || "-"}</td>
                  <td>{row.sku || "-"}</td>
                  <td>
                    {row.barcode || "Auto-generate"}
                  </td>
                  <td>{row.purchasePrice || "-"}</td>
                  <td>{row.sellingPrice || "-"}</td>
                  <td>{row.stock || "-"}</td>
                  <td>{row.minStock || "-"}</td>
                  <td>{row.unit || "-"}</td>

                  <td className="sd-excel-preview-issues">
                    <strong className={
                      !result.valid
                        ? "invalid"
                        : result.warnings.length
                          ? "warning"
                          : "valid"
                    }>
                      {!result.valid
                        ? "Invalid"
                        : result.warnings.length
                          ? "Warning"
                          : "Valid"}
                    </strong>

                    {result.errors.map((issue, index) => (
                      <p
                        key={`error-${index}`}
                        className="invalid"
                      >
                        {issue.field}: {issue.message}
                      </p>
                    ))}

                    {result.warnings.map((issue, index) => (
                      <p
                        key={`warning-${index}`}
                        className="warning"
                      >
                        {issue.field}: {issue.message}
                      </p>
                    ))}
                  </td>
                </tr>
              );
            })}

            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={11}>
                  No products match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="sd-excel-preview-pagination">
        <span>
          {filtered.length} matching products
        </span>

        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => setPage(currentPage - 1)}
        >
          Previous
        </button>

        <span>
          Page {currentPage} of {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => setPage(currentPage + 1)}
        >
          Next
        </button>
      </footer>
    </section>
  );
}