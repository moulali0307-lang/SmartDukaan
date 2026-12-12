export async function downloadProductExcelTemplate(): Promise<void> {
  const ExcelJS = await import("exceljs");

  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Mana Business";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Products");

  sheet.columns = [
    { header: "Product Name", key: "name", width: 30 },
    { header: "Category", key: "category", width: 22 },
    { header: "SKU", key: "sku", width: 22 },
    { header: "Barcode", key: "barcode", width: 28 },
    { header: "Purchase Price", key: "purchasePrice", width: 18 },
    { header: "Selling Price", key: "sellingPrice", width: 18 },
    { header: "Opening Stock", key: "stock", width: 18 },
    { header: "Minimum Stock", key: "minStock", width: 18 },
    { header: "Unit", key: "unit", width: 14 },
    { header: "Description", key: "description", width: 40 },
  ];

  const header = sheet.getRow(1);

  header.height = 30;
  header.font = {
    bold: true,
    color: { argb: "FFFFFFFF" },
    size: 11,
  };

  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF166534" },
  };

  header.alignment = {
    vertical: "middle",
    horizontal: "center",
  };

  sheet.views = [
    { state: "frozen", ySplit: 1 },
  ];

  sheet.autoFilter = "A1:J1";

  sheet.getColumn("sku").numFmt = "@";
  sheet.getColumn("barcode").numFmt = "@";
  sheet.getColumn("purchasePrice").numFmt = "0.00";
  sheet.getColumn("sellingPrice").numFmt = "0.00";
  sheet.getColumn("stock").numFmt = "0.###";
  sheet.getColumn("minStock").numFmt = "0.###";

  for (let row = 2; row <= 1001; row++) {
    sheet.getCell(`I${row}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: ['"pcs,kg,g,ltr,ml,dozen"'],
      showErrorMessage: true,
      errorTitle: "Invalid unit",
      error: "Select a unit from the dropdown.",
    };
  }

  const instructions =
    workbook.addWorksheet("Instructions");

  instructions.columns = [
    { header: "Field", key: "field", width: 25 },
    { header: "Instructions", key: "details", width: 85 },
  ];

  instructions.addRows([
    ["Product Name", "Required. Enter the product name."],
    ["Category", "Optional. Use an existing active category."],
    ["SKU", "Optional. Must be unique within your shop."],
    ["Barcode", "Optional. Leave blank for automatic generation."],
    ["Purchase Price", "Required. Non-negative, up to 2 decimal places."],
    ["Selling Price", "Required. Non-negative, up to 2 decimal places."],
    ["Opening Stock", "Required. Enter a non-negative quantity."],
    ["Minimum Stock", "Optional. Defaults to zero."],
    ["Unit", "Required. Select from the dropdown."],
    ["Description", "Optional. Maximum 500 characters."],
    ["Import Limit", "Maximum 1000 products per file."],
    ["Important", "Do not rename the Products sheet or change its headers."],
    ["Security", "Do not include formulas or macros."],
  ]);

  instructions.getRow(1).font = { bold: true };

  instructions.getColumn("details").alignment = {
    wrapText: true,
    vertical: "middle",
  };

  const buffer = await workbook.xlsx.writeBuffer();

  const bytes = new Uint8Array(buffer);

  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "ManaBusiness_Product_Template.xlsx";

  document.body.appendChild(link);

  try {
    link.click();
  } finally {
    link.remove();

    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}