import { useEffect, useState, useId } from "react";
import { Folder } from "lucide-react";
import { apiRequest } from "../../services/api";
import "./CategorySelect.css";

interface Category {
  id: string;
  name: string;
  isActive: boolean;
}

interface CategoryResponse {
  success: boolean;
  data: Category[];
}

interface CategorySelectProps {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  disabled?: boolean;
}

export default function CategorySelect({
  value,
  onChange,
  disabled = false,
}: CategorySelectProps) {
  const id = useId();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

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
          throw new Error("Unable to load categories");
        }

        if (active) {
          setCategories(response.data);
        }

      } catch (err: unknown) {
        if (active) {
          setCategories([]);
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load categories"
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadCategories();

    return () => {
      active = false;
    };
  }, [refresh]);

  const activeCategories = categories.filter(
    category => category.isActive
  );

  const selectedCategory = categories.find(
    category => category.id === value
  );

  const unavailableSelection =
    value !== null &&
    !activeCategories.some(category => category.id === value);

  return (
    <div className="sd-category-select-field">
      <label htmlFor={id}>
        <Folder size={16} />
        Product Category
      </label>

      <select
        id={id}
        value={value ?? ""}
        disabled={disabled || loading || Boolean(error)}
        aria-describedby={`${id}-help`}
        onChange={event =>
          onChange(event.target.value || null)
        }
      >
        <option value="">
          {loading ? "Loading categories..." : "Uncategorized"}
        </option>

        {unavailableSelection && (
          <option value={value ?? ""} disabled>
            {selectedCategory
              ? `${selectedCategory.name} (Inactive)`
              : "Current category unavailable"}
          </option>
        )}

        {activeCategories.map(category => (
          <option
            key={category.id}
            value={category.id}
          >
            {category.name}
          </option>
        ))}
      </select>

      <small id={`${id}-help`}>
        Optional - organize products by category.
      </small>

      {!loading && !error && activeCategories.length === 0 && (
        <small className="sd-category-select-hint">
          No active categories. Create one using Manage Categories.
        </small>
      )}

      {error && (
        <div className="sd-category-select-error" role="alert">
          <span>{error}</span>

          <button
            type="button"
            disabled={disabled}
            onClick={() => setRefresh(value => value + 1)}
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}