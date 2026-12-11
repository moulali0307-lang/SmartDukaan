import JsBarcode from "jsbarcode";

interface PrintOptions {
  shopName: string;
  productName: string;
  barcode: string;
  sellingPrice: string | number;
  currency: string;
  quantity: number;
  widthMm: number;
  heightMm: number;
  paperMode?: "THERMAL" | "A4";
  printerDpi?: 203 | 300;
  alignment?: "LEFT" | "CENTER" | "RIGHT";
  offsetXmm?: number;
  offsetYmm?: number;
}

export function printBarcodeLabels(options: PrintOptions): void {
  const {
    shopName,
    productName,
    barcode,
    sellingPrice,
    currency,
    quantity,
    widthMm,
    heightMm,
    paperMode = "THERMAL",
    printerDpi = 203,
    alignment = "CENTER",
    offsetXmm = 0,
    offsetYmm = 0,
  } = options;

  const value = barcode.trim();
  const price = Number(sellingPrice);

  if (!value || value.length > 100) {
    throw new Error("Invalid barcode.");
  }

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 100
  ) {
    throw new Error("Select between 1 and 100 labels.");
  }

  const allowedSizes = ["70x35", "80x40", "100x50"];

  if (!allowedSizes.includes(`${widthMm}x${heightMm}`)) {
    throw new Error("Invalid label size.");
  }

  if (!Number.isFinite(price) || price < 0) {
    throw new Error("Invalid selling price.");
  }

  const formattedPrice = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
  }).format(price);

  if (paperMode !== "THERMAL" && paperMode !== "A4") {
    throw new Error("Invalid paper mode.");
  }

  if (printerDpi !== 203 && printerDpi !== 300) {
    throw new Error("Unsupported printer resolution.");
  }

  const isA4 = paperMode === "A4";

  if (!["LEFT", "CENTER", "RIGHT"].includes(alignment)) {
    throw new Error("Invalid printer alignment.");
  }

  if (
    !Number.isFinite(offsetXmm) ||
    !Number.isFinite(offsetYmm) ||
    Math.abs(offsetXmm) > 3 ||
    Math.abs(offsetYmm) > 3
  ) {
    throw new Error("Printer offsets must be between -3 and 3 mm.");
  }

  const x = isA4 ? 0 : offsetXmm;
  const y = isA4 ? 0 : offsetYmm;

  const alignItems = isA4 || alignment === "CENTER"
    ? "center"
    : alignment === "LEFT"
      ? "flex-start"
      : "flex-end";

  const moduleDots = printerDpi === 203 ? 2 : 3;

  const moduleWidth = isA4
    ? 0.96
    : (moduleDots * 96) / printerDpi;
  const columns = Math.floor(192 / widthMm);
  const rows = Math.floor(279 / heightMm);
  const labelsPerSheet = columns * rows;

  const pageSize = isA4
    ? "A4 portrait"
    : `${widthMm}mm ${heightMm}mm`;

  const pageMargin = isA4 ? "9mm" : "0";

  const printWindow = window.open(
    "",
    "_blank",
    "width=850,height=700"
  );

  if (!printWindow) {
    throw new Error("Allow browser pop-ups to print labels.");
  }

  try {
    const doc = printWindow.document;

    doc.title = "Mana Business - Barcode Labels";
    doc.body.replaceChildren();

    const style = doc.createElement("style");

    style.textContent = `
      @page {
        size: ${pageSize};
        margin: ${pageMargin};
      }

      * {
        box-sizing: border-box;
      }

      html, body {
        margin: 0;
        padding: 0;
        background: white;
        color: black;
        font-family: Arial, sans-serif;
      }

      .label {
        width: ${widthMm}mm;
        height: ${heightMm}mm;
        padding: 2mm 1.5mm;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: ${alignItems};
        gap: 1mm;
        text-align: center;
        break-inside: avoid;
        break-after: ${isA4 ? "auto" : "page"};
        overflow: hidden;
      }

      .label > * {
        position: relative;
        left: ${x}mm;
        top: ${y}mm;
        flex-shrink: 0;
      }

      .label:last-child {
        break-after: auto;
      }

      .sheet {
        display: grid;
        grid-template-columns: repeat(${columns}, ${widthMm}mm);
        grid-auto-rows: ${heightMm}mm;
        justify-content: center;
        align-content: start;
        width: 192mm;
        break-after: page;
        break-inside: avoid;
      }

      .sheet:last-child {
        break-after: auto;
      }

      .sheet .label {
        margin: 0;
        outline: none;
      }

      .shop {
        font-size: 9pt;
        font-weight: bold;
        text-transform: uppercase;
      }

      .product {
        font-size: 10pt;
        font-weight: bold;
      }

      .shop, .product {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .barcode {
        display: block;
        flex-shrink: 0;
        max-width: 100%;
        height: auto;
      }

      .price {
        font-size: 12pt;
        font-weight: bold;
      }

      @media screen {
        body {
          background: #e2e8f0;
        }

        .label {
          margin: 12px auto;
          background: white;
          outline: 1px solid #cbd5e1;
        }
      }

      @media print {
        body {
          background: white;
          print-color-adjust: exact;
          -webkit-print-color-adjust: exact;
        }
      }
    `;

    doc.head.appendChild(style);

    const svg = doc.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg"
    );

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

    svg.setAttribute("class", "barcode");

    const barcodeWidth = parseFloat(
      svg.getAttribute("width") || "0"
    );

    const availableWidth = (widthMm - 3) * 96 / 25.4;

    if (
      !Number.isFinite(barcodeWidth) ||
      barcodeWidth <= 0 ||
      barcodeWidth > availableWidth
    ) {
      throw new Error(
        "Barcode is too wide for this label. Select a larger size."
      );
    }

    let sheet: HTMLElement | null = null;

    for (let index = 0; index < quantity; index++) {
      if (isA4 && index % labelsPerSheet === 0) {
        sheet = doc.createElement("section");
        sheet.className = "sheet";
        doc.body.appendChild(sheet);
      }
      const label = doc.createElement("section");
      label.className = "label";

      const shop = doc.createElement("div");
      shop.className = "shop";
      shop.textContent = shopName;

      const product = doc.createElement("div");
      product.className = "product";
      product.textContent = productName;

      const priceElement = doc.createElement("div");
      priceElement.className = "price";
      priceElement.textContent = formattedPrice;

      label.append(
        shop,
        product,
        svg.cloneNode(true),
        priceElement
      );

      if (isA4 && sheet) {
        sheet.appendChild(label);
      } else {
        doc.body.appendChild(label);
      }
    }

    for (const label of doc.querySelectorAll(".label")) {
      const bounds = label.getBoundingClientRect();

      for (const child of Array.from(label.children)) {
        const rect = child.getBoundingClientRect();

        if (
          rect.left < bounds.left + 1 ||
          rect.right > bounds.right - 1 ||
          rect.top < bounds.top + 1 ||
          rect.bottom > bounds.bottom - 1
        ) {
          throw new Error(
            "Label content exceeds printable boundaries. Reset offsets or select a larger label."
          );
        }
      }
    }

    printWindow.focus();

    printWindow.requestAnimationFrame(() => {
      printWindow.requestAnimationFrame(() => {
        if (!printWindow.closed) {
          printWindow.print();
        }
      });
    });
  } catch (error) {
    printWindow.close();
    throw error;
  }
}