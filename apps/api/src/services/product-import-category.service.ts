import { prisma } from "../lib/prisma.js";

interface ImportCategoryRow {
  rowNumber: number;
  category: string;
}

interface CategoryValidationResult {
  rowNumber: number;
  category: string;
  categoryId: string | null;
  valid: boolean;
  code:
    | "VALID"
    | "CATEGORY_NOT_FOUND"
    | "CATEGORY_INACTIVE"
    | "CATEGORY_AMBIGUOUS";
  message: string;
}

function normalizeCategory(value: string): string {
  return value.trim().toLowerCase();
}

export async function validateImportCategories(
  storeId: string,
  rows: ImportCategoryRow[]
): Promise<CategoryValidationResult[]> {
  if (rows.length < 1 || rows.length > 1000) {
    throw new Error("Invalid import row count.");
  }

  const categories = await prisma.category.findMany({
    where: { storeId },
    select: {
      id: true,
      name: true,
      isActive: true,
    },
  });

  const categoryMap = new Map<
    string,
    typeof categories
  >();

  for (const category of categories) {
    const key = normalizeCategory(category.name);
    const existing = categoryMap.get(key) ?? [];

    existing.push(category);
    categoryMap.set(key, existing);
  }

  return rows.map(row => {
    const category = row.category.trim();

    if (!category) {
      return {
        rowNumber: row.rowNumber,
        category: "",
        categoryId: null,
        valid: true,
        code: "VALID",
        message: "No category selected.",
      };
    }

    const matches = categoryMap.get(
      normalizeCategory(category)
    ) ?? [];

    if (matches.length === 0) {
      return {
        rowNumber: row.rowNumber,
        category,
        categoryId: null,
        valid: false,
        code: "CATEGORY_NOT_FOUND",
        message: "Category does not exist in this store.",
      };
    }

    if (matches.length > 1) {
      return {
        rowNumber: row.rowNumber,
        category,
        categoryId: null,
        valid: false,
        code: "CATEGORY_AMBIGUOUS",
        message: "Multiple matching categories found.",
      };
    }

    const match = matches[0]!;

    if (!match.isActive) {
      return {
        rowNumber: row.rowNumber,
        category,
        categoryId: null,
        valid: false,
        code: "CATEGORY_INACTIVE",
        message: "Category is inactive.",
      };
    }

    return {
      rowNumber: row.rowNumber,
      category: match.name,
      categoryId: match.id,
      valid: true,
      code: "VALID",
      message: "Category validated.",
    };
  });
}