import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Folder, Plus, Search, X, Pencil } from "lucide-react";
import { apiRequest } from "../services/api";
import "./CategoryManagement.css";

interface Category {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  productCount: number;
}

interface CategoryResponse {
  success: boolean;
  data: Category[];
}

interface Props {
  onClose: () => void;
}

export default function CategoryManagement({ onClose }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [blocked, setBlocked] = useState(false);

  const lock = useRef(false);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    async function load() {
      try {
        const response = await apiRequest<CategoryResponse>(
          "/api/categories"
        );

        if (!response.success) {
          throw new Error("Unable to load categories");
        }

        if (active) {
          setCategories(response.data);
          setBlocked(false);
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
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [refresh]);

  function openForm(category: Category | null = null) {
    if (lock.current || blocked) return;

    setEditing(category);
    setName(category?.name || "");
    setDescription(category?.description || "");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  async function saveCategory(event: FormEvent) {
    event.preventDefault();

    if (lock.current || blocked) return;

    if (name.trim().length < 2) {
      setError("Category name must contain at least 2 characters.");
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await apiRequest<{ success: boolean }>(
        editing
          ? "/api/categories/" + encodeURIComponent(editing.id)
          : "/api/categories",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
          }),
        }
      );

      if (!response.success) {
        throw new Error("Category save not confirmed");
      }

      setSuccess(
        editing
          ? "Category updated successfully."
          : "Category created successfully."
      );

      setShowForm(false);
      setEditing(null);
      setRefresh(value => value + 1);

    } catch (err: unknown) {
      setBlocked(true);
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to save category") +
        ". Refresh before retrying."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  async function changeStatus(category: Category) {
    if (lock.current || blocked || showForm) return;

    if (category.isActive && category.productCount > 0) {
      setError("Move active products to another category first.");
      return;
    }

    const nextStatus = !category.isActive;

    if (!window.confirm(
      `${nextStatus ? "Reactivate" : "Deactivate"} ${category.name}?`
    )) return;

    lock.current = true;
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await apiRequest<{ success: boolean }>(
        "/api/categories/" +
        encodeURIComponent(category.id) +
        "/status",
        {
          method: "PATCH",
          body: JSON.stringify({
            isActive: nextStatus,
          }),
        }
      );

      if (!response.success) {
        throw new Error("Status update not confirmed");
      }

      setSuccess("Category status updated successfully.");
      setRefresh(value => value + 1);

    } catch (err: unknown) {
      setBlocked(true);
      setError(
        (err instanceof Error
          ? err.message
          : "Unable to update category") +
        ". Refresh before retrying."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  const activeCount = categories.filter(
    category => category.isActive
  ).length;

  const visibleCategories = categories.filter(category =>
    category.name.toLowerCase().includes(
      search.trim().toLowerCase()
    )
  );

  return (
    <div className="sd-category-overlay">
      <section
        className="sd-category-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-title"
      >
        <header className="sd-category-header">
          <div>
            <h2 id="category-title">Category Management</h2>
            <p>Organize your product categories.</p>
          </div>

          <button
            type="button"
            aria-label="Close categories"
            disabled={saving}
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </header>

        {error && (
          <p role="alert" className="sd-product-error">
            {error}
          </p>
        )}

        {success && (
          <p role="status" className="sd-product-success">
            {success}
          </p>
        )}

        {!loading && !error && (
          <div className="sd-category-summary">
            <div className="total">
              Total Categories
              <strong>{categories.length}</strong>
            </div>

            <div className="active">
              Active Categories
              <strong>{activeCount}</strong>
            </div>

            <div className="inactive">
              Inactive Categories
              <strong>{categories.length - activeCount}</strong>
            </div>
          </div>
        )}

        <div className="sd-category-toolbar">
          <div className="sd-category-search">
            <Search size={18} />
            <input
              aria-label="Search categories"
              placeholder="Search categories..."
              value={search}
              maxLength={100}
              onChange={event => setSearch(event.target.value)}
            />
          </div>

          <button
            type="button"
            className="sd-product-secondary"
            disabled={saving || loading}
            onClick={() => {
              setShowForm(false);
              setEditing(null);
              setRefresh(value => value + 1);
            }}
          >
            Refresh
          </button>

          <button
            type="button"
            className="sd-product-primary"
            disabled={saving || loading || blocked || showForm}
            onClick={() => openForm()}
          >
            <Plus size={18} /> Add Category
          </button>
        </div>

        {showForm && (
          <form
            className="sd-category-form"
            onSubmit={saveCategory}
          >
            <h3>
              {editing ? "Edit Category" : "New Category"}
            </h3>

            <label>
              Category Name
              <input
                required
                minLength={2}
                maxLength={100}
                disabled={saving || blocked}
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </label>

            <label>
              Description
              <textarea
                maxLength={500}
                disabled={saving || blocked}
                value={description}
                onChange={event =>
                  setDescription(event.target.value)
                }
              />
            </label>

            <div className="sd-category-actions">
              <button
                type="button"
                className="sd-product-secondary"
                disabled={saving}
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="sd-product-primary"
                disabled={saving || blocked}
              >
                {saving ? "Saving..." : "Save Category"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p role="status">Loading categories...</p>
        ) : visibleCategories.length === 0 ? (
          <div className="sd-category-empty">
            <Folder size={40} />
            <h3>No categories found</h3>
            <p>Create a category or change your search.</p>
          </div>
        ) : (
          <div className="sd-category-grid">
            {visibleCategories.map(category => (
              <article
                className="sd-category-card"
                key={category.id}
              >
                <div className="sd-category-icon">
                  <Folder size={24} />
                </div>

                <h3>{category.name}</h3>

                <p>{category.description || "No description"}</p>

                <strong>
                  {category.productCount} active products
                </strong>

                <span className={
                  category.isActive
                    ? "sd-category-active"
                    : "sd-category-inactive"
                }>
                  {category.isActive ? "Active" : "Inactive"}
                </span>

                <div className="sd-category-actions">
                  <button
                    type="button"
                    disabled={saving || blocked || showForm}
                    onClick={() => openForm(category)}
                  >
                    <Pencil size={14} /> Edit
                  </button>

                  <button
                    type="button"
                    disabled={
                      saving ||
                      blocked ||
                      showForm ||
                      (category.isActive &&
                        category.productCount > 0)
                    }
                    onClick={() => changeStatus(category)}
                  >
                    {category.isActive
                      ? "Deactivate"
                      : "Reactivate"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        <small>Showing up to 200 categories.</small>
      </section>
    </div>
  );
}