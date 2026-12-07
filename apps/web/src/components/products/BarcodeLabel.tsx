import "./BarcodeLabel.css";
import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";

interface BarcodeLabelProps {
  shopName: string;
  productName: string;
  barcode: string;
  sellingPrice: number | string;
  currency?: string;
  widthMm?: number;
  heightMm?: number;
  paperMode?: "THERMAL" | "A4";
  printerDpi?: 203 | 300;
  alignment?: "LEFT" | "CENTER" | "RIGHT";
  offsetXmm?: number;
  offsetYmm?: number;
}

export default function BarcodeLabel({
  shopName,
  productName,
  barcode,
  sellingPrice,
  currency = "INR",
  widthMm = 70,
  heightMm = 35,
  paperMode = "THERMAL",
  printerDpi = 203,
  alignment = "CENTER",
  offsetXmm = 0,
  offsetYmm = 0,
}: BarcodeLabelProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [error, setError] = useState("");

  const value = barcode.trim();
  const price = Number(sellingPrice);
  const isA4 = paperMode === "A4";

  const moduleWidth = isA4
    ? 0.96
    : ((printerDpi === 203 ? 2 : 3) * 96) / printerDpi;

  const alignItems = isA4 || alignment === "CENTER"
    ? "center"
    : alignment === "LEFT"
      ? "flex-start"
      : "flex-end";

  const x = isA4 ? 0 : offsetXmm;
  const y = isA4 ? 0 : offsetYmm;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    svg.replaceChildren();
    setError("");

    if (!value) {
      setError("Barcode is missing.");
      return;
    }

    try {
      JsBarcode(svg, value, {
        format: "CODE128",
        width: moduleWidth,
        height: 42,
        displayValue: true,
        fontSize: 10,
        margin: 0,
        marginLeft: Math.ceil(moduleWidth * 10),
        marginRight: Math.ceil(moduleWidth * 10),
        marginTop: 2,
        marginBottom: 2,
        background: "#ffffff",
        lineColor: "#000000",
      });
    } catch {
      svg.replaceChildren();
      setError("Unable to render barcode.");
    }
  }, [value, moduleWidth]);

  const formattedPrice = Number.isFinite(price)
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency,
      }).format(price)
    : "Invalid price";

  return (
    <article
      className="sd-barcode-label"
      style={{
        width: `${widthMm}mm`,
        height: `${heightMm}mm`,
        minHeight: `${heightMm}mm`,
        padding: "2mm 1.5mm",
        boxSizing: "border-box",
        overflow: "hidden",
        flexShrink: 0,
        alignItems,
        gap: "1mm",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems,
          gap: "1mm",
          width: "100%",
          transform: `translate(${x}mm, ${y}mm)`,
        }}
      >
      <div className="sd-label-shop">
        {shopName}
      </div>

      <div className="sd-label-product">
        {productName}
      </div>

      <svg
        ref={svgRef}
        role="img"
        aria-label={`Barcode ${value}`}
        style={{ display: error ? "none" : "block" }}
      />

      {error && (
        <p role="alert">{error}</p>
      )}

      <strong className="sd-label-price">
        {formattedPrice}
      </strong>
      </div>
    </article>
  );
}