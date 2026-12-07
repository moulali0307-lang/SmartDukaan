import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Check, X, Barcode } from "lucide-react";
import CategorySelect from "../components/products/CategorySelect";
import { apiRequest } from "../services/api";
import "./Products.css";

interface Props {
  request: {
    id: string;
    barcode: string;
    suggestedName: string | null;
    requestedBy: {
      name: string;
    };
  };
  onClose: () => void;
  onApproved: () => void;
}

interface ApprovalResponse {
  success: boolean;
  data: {
    requestId: string;
    status: "APPROVED";
    product: {
      id: string;
      name: string;
      barcode: string;
    };
  };
}

export default function ProductRequestApproval({
  request,
  onClose,
  onApproved
}: Props) {

  const [name, setName] =
    useState(request.suggestedName ?? "");

  const [sku, setSku] = useState("");

  const [categoryId, setCategoryId] =
    useState<string | null>(null);

  const [purchasePrice, setPurchasePrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [stock, setStock] = useState("0");
  const [minStock, setMinStock] = useState("0");
  const [unit, setUnit] = useState("pcs");

  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");

  const submitLock = useRef(false);

  const modalRef = useRef<HTMLElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    const modal = modalRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    function focusableElements() {
      return Array.from(
        modal?.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], [tabindex]'
        ) ?? []
      ).filter(element =>
        !element.matches(":disabled") &&
        element.tabIndex >= 0 &&
        element.getClientRects().length > 0
      );
    }

    function focusModal() {
      const elements = focusableElements();

      if (elements.length > 0) {
        elements[0].focus();
      } else {
        modal?.focus();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab") return;

      const elements = focusableElements();

      if (elements.length === 0) {
        event.preventDefault();
        modal?.focus();
        return;
      }

      const first = elements[0];
      const last = elements[elements.length - 1];

      if (!modal?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    function handleFocus(event: FocusEvent) {
      if (
        modal &&
        event.target instanceof Node &&
        !modal.contains(event.target)
      ) {
        focusModal();
      }
    }

    if (!modal?.contains(document.activeElement)) {
      focusModal();
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocus);

    return () => {
      mounted.current = false;

      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocus);

      document.body.style.overflow = previousOverflow;

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus();
      }
    };
  }, []);

  function validNumber(
    value: string,
    decimals: number,
    max: number
  ) {
    const pattern = new RegExp(
      "^\\d+(\\.\\d{1," + decimals + "})?$"
    );

    return (
      pattern.test(value.trim()) &&
      Number.isFinite(Number(value)) &&
      Number(value) >= 0 &&
      Number(value) <= max
    );
  }

  function closeForm() {
    if (!submitLock.current) onClose();
  }

  async function handleSubmit(event: FormEvent) {

    event.preventDefault();

    if (submitLock.current || blocked) return;

    setError("");

    const cleanName = name.trim();

    if (cleanName.length < 2 || cleanName.length > 150) {
      setError("Enter a valid product name.");
      return;
    }

    if (sku.trim().length > 100) {
      setError("SKU must not exceed 100 characters.");
      return;
    }

    if (
      !validNumber(purchasePrice, 2, 9999999999.99) ||
      !validNumber(sellingPrice, 2, 9999999999.99)
    ) {
      setError("Enter valid purchase and selling prices.");
      return;
    }

    if (
      !validNumber(stock, 3, 999999999.999) ||
      !validNumber(minStock, 3, 999999999.999)
    ) {
      setError("Enter valid stock quantities.");
      return;
    }

    if (
      (unit === "pcs" || unit === "dozen") &&
      (
        !Number.isInteger(Number(stock)) ||
        !Number.isInteger(Number(minStock))
      )
    ) {
      setError("This unit requires whole-number stock.");
      return;
    }

    if (
      Number(sellingPrice) < Number(purchasePrice) &&
      !window.confirm(
        "Selling price is below purchase price. Continue?"
      )
    ) {
      return;
    }

    if (!window.confirm(
      "Approve this request and register the product?"
    )) {
      return;
    }

    submitLock.current = true;
    setSaving(true);

    try {

      const response = await apiRequest<ApprovalResponse>(
        "/api/product-requests/" +
        encodeURIComponent(request.id) +
        "/approve",
        {
          method: "POST",
          body: JSON.stringify({
            name: cleanName,
            sku: sku.trim() || null,
            categoryId,
            purchasePrice: Number(purchasePrice),
            sellingPrice: Number(sellingPrice),
            stock: Number(stock),
            minStock: Number(minStock),
            unit
          })
        }
      );

      if (
        !response.success ||
        response.data?.requestId !== request.id ||
        response.data?.status !== "APPROVED" ||
        !response.data?.product?.id
      ) {
        throw new Error("Unexpected approval response.");
      }

      setBlocked(true);

    } catch (err: unknown) {

      setBlocked(true);

      setError(
        (err instanceof Error
          ? err.message
          : "Unable to approve request.") +
        " Close this form and refresh the request list before retrying."
      );

      return;

    } finally {
      submitLock.current = false;
      setSaving(false);
    }

    if (mounted.current) {
      onApproved();
    }
  }

  return (
    <div className="sd-product-overlay">

      <section
        className="sd-product-modal sd-pr-approval-modal"
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sd-approval-title"
        onKeyDown={event => {
          if (event.key === "Escape") closeForm();
        }}
      >

        <div className="sd-pr-approval-heading">

          <div>
            <h2 id="sd-approval-title">
              Approve Product
            </h2>

            <p>Register the requested product.</p>
          </div>

          <button
            type="button"
            aria-label="Close approval form"
            disabled={saving}
            onClick={closeForm}
          >
            <X size={20} />
          </button>

        </div>

        <div className="sd-pr-approval-barcode">
          <Barcode size={24} />

          <div>
            <strong>{request.barcode}</strong>

            <small>
              Requested by: {request.requestedBy.name}
            </small>
          </div>
        </div>

        <form onSubmit={handleSubmit}>

          <fieldset disabled={saving || blocked}>

            <div className="sd-pr-approval-grid">

              <label>
                Product Name *
                <input
                  required
                  autoFocus
                  maxLength={150}
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </label>

              <label>
                SKU
                <input
                  maxLength={100}
                  value={sku}
                  onChange={e => setSku(e.target.value)}
                />
              </label>

              <div>
                <CategorySelect
                  value={categoryId}
                  onChange={setCategoryId}
                  disabled={saving || blocked}
                />
              </div>

              <label>
                Unit
                <select
                  value={unit}
                  onChange={e => setUnit(e.target.value)}
                >
                  {["pcs", "kg", "g", "ltr", "ml", "dozen"]
                    .map(item => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                Purchase Price *
                <input
                  required
                  inputMode="decimal"
                  value={purchasePrice}
                  onChange={e =>
                    setPurchasePrice(e.target.value)
                  }
                />
              </label>

              <label>
                Selling Price *
                <input
                  required
                  inputMode="decimal"
                  value={sellingPrice}
                  onChange={e =>
                    setSellingPrice(e.target.value)
                  }
                />
              </label>

              <label>
                Opening Stock
                <input
                  required
                  inputMode="decimal"
                  value={stock}
                  onChange={e => setStock(e.target.value)}
                />
              </label>

              <label>
                Minimum Stock
                <input
                  required
                  inputMode="decimal"
                  value={minStock}
                  onChange={e => setMinStock(e.target.value)}
                />
              </label>

            </div>

          </fieldset>

          {error && (
            <p className="sd-pr-error" role="alert">
              {error}
            </p>
          )}

          <div className="sd-pr-approval-actions">

            <button
              type="button"
              disabled={saving}
              onClick={closeForm}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="sd-pr-approve-button"
              disabled={saving || blocked}
            >
              <Check size={17} />

              {saving
                ? "Approving..."
                : "Approve & Register"}
            </button>

          </div>

        </form>

      </section>

    </div>
  );
}
