import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { apiRequest } from "../services/api";

interface ExportProduct {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  unit: string;
  stock: string;
  minStock: string;
  purchasePrice: string;
  sellingPrice: string;
  stockValue: string;
  status: string;
}

function csvCell(
  value: string | number | null,
  textField = false
) {
  let text = String(value ?? "");

  // Protect spreadsheet applications from formula injection.
  if (
    /^[\s]*[=+\-@]/.test(text) ||
    /^[\t\r\n]/.test(text)
  ) {
    text = "'" + text;
  } else if (textField && /^\d+$/.test(text)) {
    text = "'" + text;
  }

  return '"' + text.replace(/"/g, '""') + '"';
}

export default function InventoryExport() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  async function downloadInventory() {
    if (lock.current) return;

    lock.current = true;
    setLoading(true);
    setError("");

    try {
      const response = await apiRequest<{
        success: boolean;
        data: ExportProduct[];
      }>("/api/inventory/export");

      if (!response.success) {
        throw new Error("Inventory export failed");
      }

      const headers = [
        "Product Name",
        "SKU",
        "Barcode",
        "Unit",
        "Available Stock",
        "Minimum Stock",
        "Purchase Price",
        "Selling Price",
        "Stock Value",
        "Status",
      ];

      const rows = response.data.map((product) =>
        [
          csvCell(product.name),
          csvCell(product.sku, true),
          csvCell(product.barcode, true),
          csvCell(product.unit),
          csvCell(product.stock),
          csvCell(product.minStock),
          csvCell(product.purchasePrice),
          csvCell(product.sellingPrice),
          csvCell(product.stockValue),
          csvCell(product.status),
        ].join(",")
      );

      const csv = [
        headers.map((header) => csvCell(header)).join(","),
        ...rows,
      ].join("\r\n");

      const blob = new Blob(
        ["\uFEFF", csv],
        { type: "text/csv;charset=utf-8;" }
      );

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download =
        "ManaBusiness-Inventory-" +
        new Date().toISOString().slice(0, 10) +
        ".csv";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(url),
        1000
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to export inventory"
      );
    } finally {
      lock.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="sd-inventory-export-wrap">
      <button
        type="button"
        className="sd-inventory-export"
        disabled={loading}
        onClick={downloadInventory}
      >
        <Download size={17} />
        {loading ? "Exporting..." : "Export CSV"}
      </button>

      {error && (
        <small role="alert" className="sd-export-error">
          {error}
        </small>
      )}
    </div>
  );
}