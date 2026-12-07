import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { downloadProductExcelTemplate } from "../../utils/productExcelTemplate";
import "./ProductExcelTemplateButton.css";

interface Props {
  disabled?: boolean;
}

export default function ProductExcelTemplateButton({
  disabled = false,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  async function handleDownload() {
    if (disabled || lock.current) return;

    lock.current = true;
    setLoading(true);
    setError("");

    try {
      await downloadProductExcelTemplate();
    } catch {
      setError("Unable to download template. Please try again.");
    } finally {
      lock.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="sd-excel-template-action">
      <button
        type="button"
        className="sd-excel-template-button"
        onClick={handleDownload}
        disabled={disabled || loading}
        aria-busy={loading}
      >
        <Download size={17} />
        <span>
          {loading ? "Preparing Excel..." : "Download Template"}
        </span>
      </button>

      {error && (
        <p className="sd-excel-template-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}