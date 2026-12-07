import type { ExcelProductRow } from "./productExcelReader";

const VALID_UNITS = [
  "pcs", "kg", "g", "ltr", "ml", "dozen"
] as const;

export interface ExcelValidationIssue {
  field: string;
  message: string;
}

export interface ExcelValidationResult {
  row: ExcelProductRow;
  valid: boolean;
  errors: ExcelValidationIssue[];
  warnings: ExcelValidationIssue[];
}

function validDecimal(
  value: string,
  decimals: number,
  maximum: number
): boolean {
  const pattern = new RegExp(
    `^\\d+(?:\\.\\d{1,${decimals}})?$`
  );

  if (!pattern.test(value)) return false;

  const number = Number(value);

  return (
    Number.isFinite(number) &&
    number >= 0 &&
    number <= maximum
  );
}

export function validateExcelProduct(
  input: ExcelProductRow
): ExcelValidationResult {
  const row: ExcelProductRow = {
    ...input,
    name: input.name.trim(),
    category: input.category.trim(),
    sku: input.sku.trim(),
    barcode: input.barcode.trim(),
    purchasePrice: input.purchasePrice.trim(),
    sellingPrice: input.sellingPrice.trim(),
    stock: input.stock.trim(),
    minStock: input.minStock.trim() || "0",
    unit: input.unit.trim().toLowerCase(),
    description: input.description.trim(),
  };

  const errors: ExcelValidationIssue[] = [];
  const warnings: ExcelValidationIssue[] = [];

  function addError(field: string, message: string) {
    errors.push({ field, message });
  }

  if (row.name.length < 2 || row.name.length > 150) {
    addError(
      "name",
      "Product name must contain 2 to 150 characters."
    );
  }

  if (row.sku.length > 100) {
    addError("sku", "SKU cannot exceed 100 characters.");
  }

  if (row.barcode.length > 100) {
    addError(
      "barcode",
      "Barcode cannot exceed 100 characters."
    );
  }

  if (row.description.length > 500) {
    addError(
      "description",
      "Description cannot exceed 500 characters."
    );
  }

  const purchaseValid = validDecimal(
    row.purchasePrice, 2, 9999999999.99
  );

  const sellingValid = validDecimal(
    row.sellingPrice, 2, 9999999999.99
  );

  const stockValid = validDecimal(
    row.stock, 3, 999999999.999
  );

  const minStockValid = validDecimal(
    row.minStock, 3, 999999999.999
  );

  if (!purchaseValid) {
    addError(
      "purchasePrice",
      "Enter a valid non-negative purchase price with up to 2 decimals."
    );
  }

  if (!sellingValid) {
    addError(
      "sellingPrice",
      "Enter a valid non-negative selling price with up to 2 decimals."
    );
  }

  if (!stockValid) {
    addError(
      "stock",
      "Enter valid opening stock with up to 3 decimals."
    );
  }

  if (!minStockValid) {
    addError(
      "minStock",
      "Enter valid minimum stock with up to 3 decimals."
    );
  }

  if (!VALID_UNITS.some(unit => unit === row.unit)) {
    addError(
      "unit",
      "Select pcs, kg, g, ltr, ml or dozen."
    );
  }

  if (row.unit === "pcs" || row.unit === "dozen") {
    if (stockValid && !Number.isInteger(Number(row.stock))) {
      addError("stock", "Stock must be a whole number.");
    }

    if (
      minStockValid &&
      !Number.isInteger(Number(row.minStock))
    ) {
      addError(
        "minStock",
        "Minimum stock must be a whole number."
      );
    }
  }

  if (
    purchaseValid &&
    sellingValid &&
    Number(row.sellingPrice) < Number(row.purchasePrice)
  ) {
    warnings.push({
      field: "sellingPrice",
      message: "Selling price is below purchase price.",
    });
  }

  if (
    stockValid &&
    minStockValid &&
    Number(row.stock) < Number(row.minStock)
  ) {
    warnings.push({
      field: "stock",
      message: "Opening stock is below minimum stock.",
    });
  }

  return {
    row,
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateExcelProducts(
  rows: ExcelProductRow[]
): ExcelValidationResult[] {
  if (rows.length === 0 || rows.length > 1000) {
    throw new Error("Import must contain 1 to 1000 products.");
  }

  const results = rows.map(validateExcelProduct);

  validateDuplicateIdentifiers(results, "sku", "SKU");
  validateDuplicateIdentifiers(results, "barcode", "Barcode");

  return results;
}

function validateDuplicateIdentifiers(
  results: ExcelValidationResult[],
  field: "sku" | "barcode",
  label: string
): void {
  const groups = new Map<string, ExcelValidationResult[]>();

  for (const result of results) {
    const value = result.row[field].trim();

    if (!value) continue;

    const existing = groups.get(value);

    if (existing) {
      existing.push(result);
    } else {
      groups.set(value, [result]);
    }
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;

    const rowNumbers = group.map(
      result => result.row.rowNumber
    );

    for (const result of group) {
      const otherRows = rowNumbers.filter(
        number => number !== result.row.rowNumber
      );

      result.errors.push({
        field,
        message:
          `Duplicate ${label}. Also found in Excel row(s): ` +
          otherRows.join(", ") + ".",
      });

      result.valid = false;
    }
  }
}
