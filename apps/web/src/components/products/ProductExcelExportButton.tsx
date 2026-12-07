import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";

import {
  apiRequest,
  getSharedSessionId,
} from "../../services/api";

import {
  exportProductsToExcel,
  type ExcelExportProduct,
} from "../../utils/productExcelExport";

interface Props {
  disabled?: boolean;
}

interface ExportResponse {
  success: boolean;
  total: number;
  data: (ExcelExportProduct & {
    id: string;
    isActive: boolean;
  })[];
}

export default function ProductExcelExportButton({
  disabled = false,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const lock = useRef(false);
  const mounted = useRef(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  async function handleExport() {
    if (disabled || lock.current) return;

    lock.current = true;
    setLoading(true);
    setError("");

    const abort = new AbortController();
    controller.current = abort;

    try {
      const sessionId = getSharedSessionId();

      if (!sessionId) {
        throw new Error("Please sign in again.");
      }

      const response = await apiRequest<ExportResponse>(
        "/api/products/export",
        { signal: abort.signal }
      );

      abort.signal.throwIfAborted();

      if (
        !mounted.current ||
        getSharedSessionId() !== sessionId
      ) {
        throw new Error("Account session changed.");
      }

      if (
        !response.success ||
        !Array.isArray(response.data) ||
        response.total !== response.data.length ||
        response.data.length > 10000
      ) {
        throw new Error("Invalid product export response.");
      }

      if (response.data.length === 0) {
        throw new Error("No products available to export.");
      }

      const ids = new Set(
        response.data.map(product => product.id)
      );

      if (ids.size !== response.total) {
        throw new Error("Duplicate product export data.");
      }

      await exportProductsToExcel(response.data);

    } catch (err) {
      if (mounted.current && !abort.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to export products."
        );
      }
    } finally {
      lock.current = false;
      controller.current = null;

      if (mounted.current) {
        setLoading(false);
      }
    }
  }

  return (
    <div className="sd-excel-export-wrap">
      <button
        type="button"
        className="sd-excel-export-button"
        disabled={disabled || loading}
        onClick={() => void handleExport()}
        aria-busy={loading}
      >
        <Download size={17} />
        {loading ? "Exporting..." : "Export Excel"}
      </button>

      {error && (
        <small role="alert" className="sd-product-error">
          {error}
        </small>
      )}
    </div>
  );
}