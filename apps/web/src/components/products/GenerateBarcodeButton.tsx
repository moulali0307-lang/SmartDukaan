import "./GenerateBarcodeButton.css";
import { useEffect, useRef, useState } from "react";
import { Barcode, LoaderCircle } from "lucide-react";
import { apiRequest } from "../../services/api";

interface Props {
  value: string;
  onGenerated: (barcode: string) => void;
  disabled?: boolean;
}

interface BarcodeResponse {
  success: boolean;
  data: {
    barcode: string;
    format: string;
    type: string;
  };
}

export default function GenerateBarcodeButton({
  value,
  onGenerated,
  disabled = false,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestLock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const latestValue = useRef(value);

  useEffect(() => {
    latestValue.current = value;
  }, [value]);

  useEffect(() => {
    return () => controller.current?.abort();
  }, []);

  async function handleGenerate() {
    if (disabled || requestLock.current || value.trim()) {
      return;
    }

    requestLock.current = true;
    setLoading(true);
    setError("");

    const request = new AbortController();
    controller.current = request;

    try {
      const response = await apiRequest<BarcodeResponse>(
        "/api/barcodes/generate",
        {
          method: "POST",
          signal: request.signal,
        }
      );

      if (request.signal.aborted) return;

      const barcode = response.data?.barcode;

      if (
        !response.success ||
        typeof barcode !== "string" ||
        !/^SD-[A-F0-9]{16}$/.test(barcode) ||
        response.data.format !== "CODE128" ||
        response.data.type !== "INTERNAL"
      ) {
        throw new Error("Invalid barcode response");
      }

      if (latestValue.current.trim()) {
        setError("Barcode already entered. Existing value preserved.");
        return;
      }

      onGenerated(barcode);
    } catch (err) {
      if (!request.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to generate barcode"
        );
      }
    } finally {
      requestLock.current = false;

      if (!request.signal.aborted) {
        setLoading(false);
      }
    }
  }

  return (
    <div className="sd-generate-barcode">
      <button
        type="button"
        className="sd-generate-barcode-button"
        disabled={disabled || loading || Boolean(value.trim())}
        onClick={handleGenerate}
      >
        {loading ? (
          <LoaderCircle size={17} />
        ) : (
          <Barcode size={17} />
        )}

        {loading ? "Generating..." : "Generate Barcode"}
      </button>

      {error && (
        <small role="alert" className="sd-barcode-error">
          {error}
        </small>
      )}
    </div>
  );
}