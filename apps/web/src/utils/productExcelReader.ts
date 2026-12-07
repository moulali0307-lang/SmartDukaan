const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_PRODUCTS = 1000;

const EXPECTED_HEADERS = [
  "Product Name",
  "Category",
  "SKU",
  "Barcode",
  "Purchase Price",
  "Selling Price",
  "Opening Stock",
  "Minimum Stock",
  "Unit",
  "Description",
];

export interface ExcelProductRow {
  rowNumber: number;
  name: string;
  category: string;
  sku: string;
  barcode: string;
  purchasePrice: string;
  sellingPrice: string;
  stock: string;
  minStock: string;
  unit: string;
  description: string;
}

function readCell(
  value: unknown,
  rowNumber: number,
  columnName: string,
  textOnly = false
): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (
    !textOnly &&
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    return String(value);
  }

  throw new Error(
    `Row ${rowNumber}: ${columnName} contains an unsupported value. ` +
    "Use plain text or permitted numbers. Formulas are not allowed."
  );
}

export async function readProductExcel(
  file: File
): Promise<ExcelProductRow[]> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    throw new Error("Only .xlsx files are supported.");
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    throw new Error("Select a non-empty Excel file up to 5 MB.");
  }

  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();

  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error("Invalid or unreadable Excel workbook.");
  }

  const sheet = workbook.getWorksheet("Products");

  if (!sheet) {
    throw new Error("Products worksheet not found.");
  }

  const header = sheet.getRow(1);

  for (let i = 0; i < EXPECTED_HEADERS.length; i++) {
    const actual = readCell(
      header.getCell(i + 1).value,
      1,
      EXPECTED_HEADERS[i],
      true
    );

    if (actual !== EXPECTED_HEADERS[i]) {
      throw new Error(
        `Invalid column ${i + 1}. Expected ${EXPECTED_HEADERS[i]}.`
      );
    }
  }

  if (sheet.columnCount > EXPECTED_HEADERS.length) {
    throw new Error("Unexpected extra columns found.");
  }

  if (sheet.rowCount > MAX_PRODUCTS + 1) {
    throw new Error("Maximum 1000 product rows are supported.");
  }

  const products: ExcelProductRow[] = [];

  for (let index = 2; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);

    const values = EXPECTED_HEADERS.map((name, column) =>
      readCell(
        row.getCell(column + 1).value,
        index,
        name,
        [0, 1, 2, 3, 8, 9].includes(column)
      )
    );

    if (values.every(value => value === "")) {
      continue;
    }

    products.push({
      rowNumber: index,
      name: values[0],
      category: values[1],
      sku: values[2],
      barcode: values[3],
      purchasePrice: values[4],
      sellingPrice: values[5],
      stock: values[6],
      minStock: values[7],
      unit: values[8],
      description: values[9],
    });
  }

  if (products.length === 0) {
    throw new Error("No products found in the Excel file.");
  }

  return products;
}