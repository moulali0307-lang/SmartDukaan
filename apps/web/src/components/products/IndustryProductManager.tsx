import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../services/api";
import "./IndustryProductManager.css";

type Field = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
};

type Mode =
  | "details"
  | "serials"
  | "batches"
  | "variants"
  | "wholesale";

type DataRow = Record<string, unknown>;

type ApiResult = {
  success: boolean;
  data: DataRow;
};

const detailFields: Field[] = [
  { key: "brand", label: "Brand" },
  { key: "modelNumber", label: "Model number" },
  { key: "manufacturer", label: "Manufacturer" },
  { key: "partNumber", label: "Part number" },
  {
    key: "warrantyMonths",
    label: "Warranty months",
    type: "number",
  },
  {
    key: "vehicleCompatibility",
    label: "Vehicle compatibility",
  },
  {
    key: "wholesalePrice",
    label: "Wholesale price",
    type: "number",
  },
  {
    key: "minimumOrderQuantity",
    label: "Minimum wholesale quantity",
    type: "number",
  },
  {
    key: "weightGrams",
    label: "Weight in grams",
    type: "number",
  },
  { key: "purity", label: "Purity" },
];

const industryFields: Record<string, string[]> = {
  RETAIL: ["brand", "manufacturer"],
  GROCERY: ["brand", "manufacturer"],
  SUPERMARKET: ["brand", "manufacturer"],
  PHARMACY: ["brand", "manufacturer"],
  MOBILE: [
    "brand", "modelNumber",
    "manufacturer", "warrantyMonths",
  ],
  ELECTRONICS: [
    "brand", "modelNumber",
    "manufacturer", "warrantyMonths",
  ],
  MACHINERY: [
    "brand", "modelNumber", "manufacturer",
    "partNumber", "warrantyMonths",
  ],
  HARDWARE: [
    "brand", "manufacturer", "partNumber",
  ],
  FASHION: ["brand", "manufacturer"],
  FOOTWEAR: ["brand", "manufacturer"],
  WHOLESALE: [
    "brand", "manufacturer",
    "wholesalePrice", "minimumOrderQuantity",
  ],
  AUTOMOBILE: [
    "brand", "partNumber",
    "vehicleCompatibility", "warrantyMonths",
  ],
  JEWELLERY: ["weightGrams", "purity"],
  CONSTRUCTION: [
    "brand", "manufacturer",
    "wholesalePrice", "minimumOrderQuantity",
  ],
  AGRICULTURE: ["brand", "manufacturer"],
  RESTAURANT: ["brand"],
  SERVICE: ["brand", "modelNumber"],
  MANUFACTURING: [
    "brand", "modelNumber", "partNumber",
  ],
  OTHER: ["brand", "manufacturer"],
};

const tabs: { key: Mode; label: string }[] = [
  { key: "details", label: "Product Details" },
  { key: "serials", label: "Serial & IMEI" },
  { key: "batches", label: "Batch & Expiry" },
  { key: "variants", label: "Size & Color" },
  { key: "wholesale", label: "Wholesale Quote" },
];

const forms: Record<
  Exclude<Mode, "details">,
  Field[]
> = {
  serials: [
    {
      key: "serialNumber",
      label: "Serial number",
      required: true,
    },
    { key: "imei", label: "IMEI number" },
  ],

  batches: [
    {
      key: "batchNumber",
      label: "Batch number",
      required: true,
    },
    {
      key: "manufacturingDate",
      label: "Manufacturing date",
      type: "date",
    },
    {
      key: "expiryDate",
      label: "Expiry date",
      type: "date",
    },
    {
      key: "quantity",
      label: "Batch quantity",
      type: "number",
      required: true,
    },
    {
      key: "purchasePrice",
      label: "Purchase price",
      type: "number",
    },
    {
      key: "sellingPrice",
      label: "Selling price",
      type: "number",
    },
  ],

  variants: [
    {
      key: "variantName",
      label: "Variant name",
      required: true,
    },
    { key: "size", label: "Size" },
    { key: "color", label: "Color" },
    { key: "sku", label: "Variant SKU" },
    { key: "barcode", label: "Variant barcode" },
    {
      key: "stock",
      label: "Variant stock",
      type: "number",
      required: true,
    },
    {
      key: "sellingPrice",
      label: "Variant selling price",
      type: "number",
    },
  ],

  wholesale: [
    {
      key: "quantity",
      label: "Order quantity",
      type: "number",
      required: true,
    },
  ],
};

function availableModes(code: string): Mode[] {
  switch (code) {
    case "MOBILE":
    case "ELECTRONICS":
    case "MACHINERY":
    case "AUTOMOBILE":
      return ["details", "serials"];

    case "PHARMACY":
    case "GROCERY":
    case "SUPERMARKET":
    case "AGRICULTURE":
      return ["details", "batches"];

    case "FASHION":
    case "FOOTWEAR":
      return ["details", "variants"];

    case "WHOLESALE":
    case "CONSTRUCTION":
      return ["details", "wholesale"];

    default:
      return ["details"];
  }
}

function display(value: unknown): string {
  if (value === null || value === undefined) {
    return "-";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

interface Props {
  product: {
    id: string;
    name: string;
    stock: string | number;
    isActive: boolean;
  };
  businessTypeCode: string;
}

export default function IndustryProductManager({
  product,
  businessTypeCode,
}: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("details");
  const [preview, setPreview] = useState(false);
  const [form, setForm] =
    useState<Record<string, string>>({});
  const [rows, setRows] = useState<DataRow[]>([]);
  const [result, setResult] =
    useState<DataRow | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [reload, setReload] = useState(0);

  const lock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  const base =
    "/api/products/" + encodeURIComponent(product.id);

  const allowed = availableModes(businessTypeCode);

  const endpoint =
    mode === "details"
      ? base + "/industry-details"
      : mode === "wholesale"
        ? base + "/wholesale-quote"
        : base + "/" + mode;

  const fields =
    mode === "details"
      ? detailFields.filter(field =>
          preview ||
          (industryFields[businessTypeCode] ?? [])
            .includes(field.key)
        )
      : forms[mode];

  useEffect(() => {
    if (open && !dialog.current?.open) {
      dialog.current?.showModal();
    }

    if (!open && dialog.current?.open) {
      dialog.current.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();

    setForm({});
    setRows([]);
    setResult(null);
    setError("");
    setSuccess("");

    if (mode === "wholesale") {
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);

    apiRequest<ApiResult>(endpoint, {
      signal: controller.signal,
    })
      .then(response => {
        if (controller.signal.aborted) return;

        const data = response.data;

        if (mode === "details") {
          const details = data.industryDetails;

          if (details && typeof details === "object") {
            const values: Record<string, string> = {};

            for (const field of detailFields) {
              const value =
                (details as DataRow)[field.key];

              values[field.key] =
                value == null ? "" : String(value);
            }

            setForm(values);
          }
        } else {
          const list = data[mode];

          setRows(
            Array.isArray(list)
              ? list as DataRow[]
              : []
          );
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load product information."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();

  }, [open, mode, endpoint, reload]);

  function close() {
    if (lock.current) return;
    setOpen(false);
    setPreview(false);
    setMode("details");
  }

  function changeMode(next: Mode) {
    if (lock.current) return;
    setMode(next);
    setForm({});
    setResult(null);
  }

  async function submit() {
    if (lock.current || loading) return;

    if (!product.isActive) return;

    if (!allowed.includes(mode) || preview) {
      setError("Preview mode is read-only.");
      return;
    }

    setError("");
    setSuccess("");
    setResult(null);

    const payload: DataRow = {};

    for (const field of fields) {
      const value = (form[field.key] ?? "").trim();

      if (!value) {
        if (field.required) {
          setError(field.label + " is required.");
          return;
        }

        if (mode === "details") {
          payload[field.key] = null;
        }

        continue;
      }

      if (field.type === "number") {
        const number = Number(value);

        if (!Number.isFinite(number) || number < 0) {
          setError("Invalid " + field.label);
          return;
        }

        payload[field.key] = number;
      } else {
        payload[field.key] = value;
      }
    }

    lock.current = true;
    setSaving(true);

    try {
      const response = await apiRequest<ApiResult>(
        endpoint,
        {
          method: mode === "details" ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }
      );

      if (mode === "wholesale") {
        setResult(response.data);
        setSuccess("Quotation calculated.");
      } else if (mode === "details") {
        setSuccess("Product details saved.");
      } else {
        setRows(previous => [
          response.data,
          ...previous,
        ]);

        setForm({});
        setSuccess("Record registered successfully.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save information."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  async function warranty(serialId: string) {
    if (lock.current) return;

    lock.current = true;
    setSaving(true);
    setError("");
    setResult(null);

    try {
      const response = await apiRequest<ApiResult>(
        "/api/products/serials/" +
        encodeURIComponent(serialId) +
        "/warranty"
      );

      setResult(response.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load warranty."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  const columns: Record<string, string[]> = {
    serials: ["serialNumber", "imei", "status"],
    batches: [
      "batchNumber", "quantity",
      "manufacturingDate", "expiryDate", "expiry",
    ],
    variants: [
      "variantName", "size", "color",
      "sku", "barcode", "stock", "sellingPrice",
    ],
  };

  return (
    <>
      <button
        type="button"
        className="sd-industry-launch"
        onClick={() => {
          setMode("details");
          setOpen(true);
        }}
      >
        Advanced
      </button>

      <dialog
        ref={dialog}
        className="sd-industry-dialog"
        onCancel={event => {
          event.preventDefault();
          close();
        }}
      >
        {open && (
          <div className="sd-industry-content">
            <header className="sd-industry-header">
              <div>
                <small>MANA BUSINESS</small>
                <h2>Advanced Product Manager</h2>
                <p>{product.name}</p>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={close}
                aria-label="Close product manager"
              >
                Close
              </button>
            </header>

            <div className="sd-industry-summary">
              <span>Industry: {businessTypeCode}</span>
              <span>Product stock: {product.stock}</span>
            </div>

            <label className="sd-industry-preview">
              <input
                type="checkbox"
                checked={preview}
                disabled={saving}
                onChange={event => {
                  setPreview(event.target.checked);
                  changeMode("details");
                }}
              />
              Preview all industry modules (read-only)
            </label>

            <nav className="sd-industry-tabs">
              {tabs
                .filter(tab =>
                  preview || allowed.includes(tab.key)
                )
                .map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    disabled={saving}
                    className={
                      mode === tab.key ? "active" : ""
                    }
                    onClick={() => changeMode(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
            </nav>

            {loading && <p>Loading information...</p>}

            {error && (
              <p role="alert" className="sd-industry-error">
                {error}
              </p>
            )}

            {success && (
              <p role="status" className="sd-industry-success">
                {success}
              </p>
            )}

            {!loading && (
              <form
                onSubmit={event => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <div className="sd-industry-fields">
                  {fields.map(field => (
                    <label key={field.key}>
                      <span>{field.label}</span>

                      <input
                        type={field.type ?? "text"}
                        step={
                          field.type === "number"
                            ? "any"
                            : undefined
                        }
                        min={
                          field.type === "number"
                            ? 0
                            : undefined
                        }
                        required={field.required ?? false}
                        disabled={
                          saving ||
                          preview ||
                          !product.isActive
                        }
                        value={form[field.key] ?? ""}
                        onChange={event => {
                          const value = event.target.value;

                          setForm(previous => ({
                            ...previous,
                            [field.key]: value,
                          }));
                        }}
                      />
                    </label>
                  ))}
                </div>

                <div className="sd-industry-actions">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      setReload(value => value + 1)
                    }
                  >
                    Refresh
                  </button>

                  <button
                    type="submit"
                    className="sd-industry-primary"
                    disabled={
                      saving ||
                      preview ||
                      !product.isActive ||
                      fields.length === 0
                    }
                  >
                    {saving
                      ? "Processing..."
                      : mode === "wholesale"
                        ? "Calculate Quote"
                        : mode === "details"
                          ? "Save Details"
                          : "Register Record"}
                  </button>
                </div>
              </form>
            )}

            {rows.length > 0 && (
              <div className="sd-industry-records">
                {rows.map((row, index) => (
                  <article key={String(row.id ?? index)}>
                    {(columns[mode] ?? []).map(key => (
                      <div key={key}>
                        <small>{key}</small>
                        <strong>{display(row[key])}</strong>
                      </div>
                    ))}

                    {mode === "serials" &&
                      typeof row.id === "string" && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void warranty(String(row.id))
                          }
                        >
                          Check Warranty
                        </button>
                      )}
                  </article>
                ))}
              </div>
            )}

            {result && (
              <section className="sd-industry-result">
                <h3>
                  {mode === "wholesale"
                    ? "Wholesale Quotation"
                    : "Warranty Information"}
                </h3>

                {Object.entries(result).map(([key, value]) => (
                  <div key={key}>
                    <small>{key}</small>
                    <strong>{display(value)}</strong>
                  </div>
                ))}
              </section>
            )}

            <footer className="sd-industry-note">
              Stock allocation does not increase product stock.
              Wholesale quotes do not create sales.
            </footer>
          </div>
        )}
      </dialog>
    </>
  );
}