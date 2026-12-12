export interface ExcelExportProduct {
  name: string;
  category: string;
  sku: string;
  barcode: string;
  purchasePrice: string | number;
  sellingPrice: string | number;
  stock: string | number;
  minStock: string | number;
  unit: string;
  description: string;
}

export async function exportProductsToExcel(
  products: ExcelExportProduct[]
): Promise<void> {
  if (products.length === 0) {
    throw new Error("No products available to export.");
  }

  const ExcelJS = await import("exceljs");

  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Mana Business";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Products");

  sheet.columns = [
    { header: "Product Name", key: "name", width: 30 },
    { header: "Category", key: "category", width: 22 },
    { header: "SKU", key: "sku", width: 24 },
    { header: "Barcode", key: "barcode", width: 28 },
    { header: "Purchase Price", key: "purchasePrice", width: 18 },
    { header: "Selling Price", key: "sellingPrice", width: 18 },
    { header: "Opening Stock", key: "stock", width: 18 },
    { header: "Minimum Stock", key: "minStock", width: 18 },
    { header: "Unit", key: "unit", width: 14 },
    { header: "Description", key: "description", width: 40 },
  ];

  sheet.views = [
    { state: "frozen", ySplit: 1 }
  ];

  sheet.autoFilter = {
    from: "A1",
    to: "J1",
  };

  sheet.getRow(1).height = 30;

  sheet.getRow(1).eachCell(cell => {
    cell.font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
      size: 11,
    };

    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF166534" },
    };

    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
    };
  });

  function numeric(value: string | number): number {
    if (typeof value === "string" && !value.trim()) {
      throw new Error("Missing numeric product value.");
    }

    const result = Number(value);

    if (!Number.isFinite(result) || result < 0) {
      throw new Error("Invalid numeric product value.");
    }

    return result;
  }

  for (const product of products) {
    const row = sheet.addRow({
      name: String(product.name ?? ""),
      category: String(product.category ?? ""),
      sku: String(product.sku ?? ""),
      barcode: String(product.barcode ?? ""),
      purchasePrice: numeric(product.purchasePrice),
      sellingPrice: numeric(product.sellingPrice),
      stock: numeric(product.stock),
      minStock: numeric(product.minStock),
      unit: String(product.unit ?? ""),
      description: String(product.description ?? ""),
    });

    row.height = 22;

    if (row.number % 2 === 0) {
      row.eachCell({ includeEmpty: true }, cell => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF0FDF4" },
        };
      });
    }
  }

  sheet.getColumn("sku").numFmt = "@";
  sheet.getColumn("barcode").numFmt = "@";
  sheet.getColumn("purchasePrice").numFmt = "0.00";
  sheet.getColumn("sellingPrice").numFmt = "0.00";
  sheet.getColumn("stock").numFmt = "0.###";
  sheet.getColumn("minStock").numFmt = "0.###";

  const instructions =
    workbook.addWorksheet("Instructions");

  instructions.getColumn(1).width = 100;

  instructions.addRows([
    ["MANA BUSINESS - PRODUCT EXPORT"],
    ["Exported products: " + products.length],
    ["Export date: " + new Date().toISOString()],
    ["Opening Stock contains the current stock at export time."],
    ["SKU and barcode columns must remain text."],
    ["This file contains confidential business pricing."],
    ["Do not re-import existing products as new products."],
    ["This export is not a complete database backup."],
  ]);

  instructions.getRow(1).font = {
    bold: true,
    size: 16,
    color: { argb: "FF166534" },
  };

  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const url = URL.createObjectURL(blob);

  const date = new Date().toISOString().slice(0, 10);

  const link = document.createElement("a");

  link.href = url;
  link.download = `ManaBusiness-Products-${date}.xlsx`;

  document.body.appendChild(link);

  try {
    link.click();
  } finally {
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}