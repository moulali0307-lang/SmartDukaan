import { printBarcodeLabels } from "../../utils/printBarcodeLabels";
import { useEffect, useRef, useState } from "react";
import { Printer, X } from "lucide-react";
import BarcodeLabel from "./BarcodeLabel";
import "./BarcodePrintDialog.css";

interface Props {
  shopName: string;
  productName: string;
  barcode: string;
  sellingPrice: string | number;
  currency?: string;
  onClose: () => void;
}

export default function BarcodePrintDialog({
  shopName,
  productName,
  barcode,
  sellingPrice,
  currency = "INR",
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [quantity, setQuantity] = useState("1");
  const [printError, setPrintError] = useState("");
  const [labelSize, setLabelSize] = useState("70x35");
  const [paperMode, setPaperMode] =
    useState<"THERMAL" | "A4">("THERMAL");

  const labelSizes = {
    "70x35": { width: 70, height: 35 },
    "80x40": { width: 80, height: 40 },
    "100x50": { width: 100, height: 50 },
  } as const;

  const selectedSize =
    labelSizes[labelSize as keyof typeof labelSizes] ??
    labelSizes["70x35"];

  const [printerDpi, setPrinterDpi] =
    useState<203 | 300>(203);

  const [alignment, setAlignment] =
    useState<"LEFT" | "CENTER" | "RIGHT">("CENTER");

  const [offsetXmm, setOffsetXmm] = useState(0);
  const [offsetYmm, setOffsetYmm] = useState(0);

  const count = Number(quantity);

  const labelsPerSheet =
    Math.floor(192 / selectedSize.width) *
    Math.floor(279 / selectedSize.height);

  const requiredSheets =
    Math.ceil(count / labelsPerSheet);

  const validQuantity =
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 100;

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  function handlePrint() {
    if (!validQuantity) return;

    setPrintError("");

    try {
      printBarcodeLabels({
        shopName,
        productName,
        barcode,
        sellingPrice,
        currency,
        quantity: count,
        paperMode,
        printerDpi,
        alignment,
        offsetXmm,
        offsetYmm,
        widthMm: selectedSize.width,
        heightMm: selectedSize.height,
      });
    } catch (error) {
      setPrintError(
        error instanceof Error
          ? error.message
          : "Unable to print barcode labels."
      );
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="sd-barcode-print-dialog"
      aria-labelledby="sd-print-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="sd-print-header">
        <div>
          <h2 id="sd-print-title">Print Barcode</h2>
          <p>Preview product barcode labels.</p>
        </div>

        <button
          type="button"
          aria-label="Close barcode preview"
          onClick={onClose}
        >
          <X size={22} />
        </button>
      </header>

      <div className="sd-print-settings">
        <label>
          Paper type
          <select
            value={paperMode}
            onChange={(event) => {
              setPaperMode(
                event.target.value === "A4"
                  ? "A4"
                  : "THERMAL"
              );
              setPrintError("");
            }}
          >
            <option value="THERMAL">
              Thermal / Single Label
            </option>
            <option value="A4">
              A4 Sticker Sheet
            </option>
          </select>
        </label>
        <label>
          Label size
          <select
  value={labelSize}
  onChange={(event) => setLabelSize(event.target.value)}
>
  <option value="70x35">70 x 35 mm</option>
  <option value="80x40">80 x 40 mm</option>
  <option value="100x50">100 x 50 mm</option>
</select>
        </label>

        <label>
          Number of labels
          <input
            type="number"
            min="1"
            max="100"
            step="1"
            value={quantity}
            onChange={(event) =>
              setQuantity(event.target.value)
            }
          />
        </label>
      </div>

      {paperMode === "THERMAL" && (
        <div className="sd-print-settings">
          <label>
            Printer resolution
            <select
              value={printerDpi}
              onChange={(event) => {
                setPrinterDpi(
                  event.target.value === "300" ? 300 : 203
                );
                setPrintError("");
              }}
            >
              <option value="203">203 DPI - Standard</option>
              <option value="300">300 DPI - High Resolution</option>
            </select>
          </label>
        </div>
      )}

      {paperMode === "THERMAL" && (
        <div className="sd-print-settings">
          <label>
            Horizontal alignment
            <select
              value={alignment}
              onChange={(event) => {
                const value = event.target.value;

                setAlignment(
                  value === "LEFT"
                    ? "LEFT"
                    : value === "RIGHT"
                      ? "RIGHT"
                      : "CENTER"
                );

                setPrintError("");
              }}
            >
              <option value="LEFT">Left</option>
              <option value="CENTER">Center</option>
              <option value="RIGHT">Right</option>
            </select>
          </label>

          <label>
            Horizontal offset: {offsetXmm} mm
            <input
              type="range"
              min="-3"
              max="3"
              step="0.5"
              value={offsetXmm}
              onChange={(event) => {
                setOffsetXmm(Number(event.target.value));
                setPrintError("");
              }}
            />
          </label>

          <label>
            Vertical offset: {offsetYmm} mm
            <input
              type="range"
              min="-3"
              max="3"
              step="0.5"
              value={offsetYmm}
              onChange={(event) => {
                setOffsetYmm(Number(event.target.value));
                setPrintError("");
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              setAlignment("CENTER");
              setOffsetXmm(0);
              setOffsetYmm(0);
              setPrintError("");
            }}
          >
            Reset Alignment
          </button>
        </div>
      )}

      <div className="sd-print-preview">
        <BarcodeLabel
          shopName={shopName}
          productName={productName}
          barcode={barcode}
          sellingPrice={sellingPrice}
          currency={currency}
          widthMm={selectedSize.width}
          heightMm={selectedSize.height}
          paperMode={paperMode}
          printerDpi={printerDpi}
          alignment={alignment}
          offsetXmm={offsetXmm}
          offsetYmm={offsetYmm}
        />
      </div>

      <p className="sd-print-summary">
        {validQuantity
          ? `${count} label(s) selected`
          : "Enter a quantity between 1 and 100."}
      </p>

      {paperMode === "A4" && validQuantity && (
        <div className="sd-print-sheet-info">
          <strong>A4 Sheet Summary</strong>
          <span>Labels per sheet: {labelsPerSheet}</span>
          <span>Sheets required: {requiredSheets}</span>
        </div>
      )}

      {printError && (
        <p role="alert" className="sd-print-error">
          {printError}
        </p>
      )}

      <footer className="sd-print-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>

        <button
          type="button"
          className="sd-print-primary"
          disabled={!validQuantity || !barcode.trim()}
          onClick={handlePrint}
        >
          <Printer size={18} />
          Print Labels
        </button>
      </footer>
    </dialog>
  );
}