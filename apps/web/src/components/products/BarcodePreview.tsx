import "./BarcodePreview.css";
import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";

interface Props {
  barcode: string;
}

export default function BarcodePreview({ barcode }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [failedBarcode, setFailedBarcode] =
    useState<string | null>(null);

  const value = barcode.trim();

  useEffect(() => {
    const svg = svgRef.current;

    if (!svg || !value) return;

    svg.replaceChildren();

    try {
      JsBarcode(svg, value, {
        format: "CODE128",
        width: 2,
        height: 65,
        displayValue: true,
        fontSize: 13,
        margin: 12,
        background: "#ffffff",
        lineColor: "#000000",
      });

      setFailedBarcode(null);
    } catch {
      svg.replaceChildren();
      setFailedBarcode(value);
    }
  }, [value]);

  if (!value) return null;

  return (
    <div className="sd-barcode-preview">
      <span className="sd-barcode-preview-title">
        Barcode Preview
      </span>

      <div className="sd-barcode-preview-paper">
        <svg
          ref={svgRef}
          role="img"
          aria-label={`Code 128 barcode: ${value}`}
          style={{
            display: failedBarcode === value
              ? "none"
              : "block",
          }}
        />

        {failedBarcode === value && (
          <p role="alert">
            Unable to render this barcode.
          </p>
        )}
      </div>

      <small>CODE128 - Save product before billing.</small>
    </div>
  );
}