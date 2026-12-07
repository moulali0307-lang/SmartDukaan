import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";

interface Category {
  id: string;
  name: string;
  isActive: boolean;
}

interface CategoryResponse {
  success: boolean;
  data: Category[];
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  refresh: number;
  disabled?: boolean;
}

export default function CategoryFilter({
  value,
  onChange,
  refresh,
  disabled = false,
}: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    async function loadCategories() {
      try {
        const response = await apiRequest<CategoryResponse>(
          "/api/categories"
        );

        if (!response.success || !Array.isArray(response.data)) {
          throw new Error("Unable to load categories.");
        }

        if (active) {
          setCategories(response.data);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load categories."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadCategories();

    return () => {
      active = false;
    };
  }, [refresh]);

  return (
    <div className="sd-category-filter">
      <label htmlFor="product-category-filter">
        Category
      </label>

      <select
        id="product-category-filter"
        value={value}
        disabled={disabled || loading}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="ALL">All Categories</option>

        <option value="UNCATEGORIZED">
          Uncategorized
        </option>

        {value !== "ALL" &&
          value !== "UNCATEGORIZED" &&
          !categories.some(category => category.id === value) && (
            <option value={value}>
              Selected category
            </option>
          )}

        {categories.map(category => (
          <option key={category.id} value={category.id}>
            {category.name}
            {!category.isActive ? " (Inactive)" : ""}
          </option>
        ))}
      </select>

      {loading && <small>Loading categories...</small>}

      {error && <small role="alert">{error}</small>}
    </div>
  );
}
