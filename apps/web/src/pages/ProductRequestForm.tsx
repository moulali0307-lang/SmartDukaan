import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Barcode, Send, X } from "lucide-react";
import { apiRequest } from "../services/api";
import "./ProductRequestForm.css";

interface ProductRequestFormProps {
  barcode: string;
  onClose: () => void;
  onSubmitted: (barcode: string) => void;
}

export default function ProductRequestForm({
  barcode,
  onClose,
  onSubmitted
}: ProductRequestFormProps) {

  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");

  const submitLock = useRef(false);

  const modalRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const modal = modalRef.current;

    if (!modal) return;

    modal.focus();

    function keepFocus(event: FocusEvent) {
      if (
        event.target instanceof Node &&
        !modal?.contains(event.target)
      ) {
        modal?.focus();
      }
    }

    function handleTab(event: KeyboardEvent) {
      if (event.key !== "Tab" || !modal) return;

      const elements = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]'
        )
      ).filter(element =>
        element.getClientRects().length > 0
      );

      const first = elements[0];
      const last = elements[elements.length - 1];

      if (!first || !last) {
        event.preventDefault();
        modal.focus();
        return;
      }

      const active = document.activeElement;

      if (
        event.shiftKey &&
        (active === first ||
          active === modal ||
          !modal.contains(active))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (active === last ||
          active === modal ||
          !modal.contains(active))
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("focusin", keepFocus);
    document.addEventListener("keydown", handleTab);

    return () => {
      document.removeEventListener("focusin", keepFocus);
      document.removeEventListener("keydown", handleTab);

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);


  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitLock.current || blocked) return;

    setError("");

    const cleanBarcode = barcode.trim();
    const cleanName = name.trim();
    const cleanNotes = notes.trim();

    if (!cleanBarcode || cleanBarcode.length > 100) {
      setError("Invalid barcode.");
      return;
    }

    if (
      cleanName &&
      (cleanName.length < 2 || cleanName.length > 150)
    ) {
      setError("Product name must contain 2 to 150 characters.");
      return;
    }

    if (cleanNotes.length > 500) {
      setError("Notes cannot exceed 500 characters.");
      return;
    }

    submitLock.current = true;
    setSaving(true);

    try {
      const response = await apiRequest<{
        success: boolean;
        message: string;
        data?: {
          id: string;
          barcode: string;
          status: string;
        };
      }>("/api/product-requests", {
        method: "POST",
        body: JSON.stringify({
          barcode: cleanBarcode,
          ...(cleanName
            ? { suggestedName: cleanName }
            : {}),
          ...(cleanNotes
            ? { notes: cleanNotes }
            : {})
        })
      });

      if (
        !response.success ||
        !response.data?.id ||
        response.data.barcode !== cleanBarcode ||
        response.data.status !== "PENDING"
      ) {
        throw new Error("Unable to confirm request submission.");
      }

      setBlocked(true);

    } catch (err) {
      setBlocked(true);

      setError(
        (err instanceof Error
          ? err.message
          : "Unable to submit registration request.") +
        " Check your request history before submitting again."
      );

      return;

    } finally {
      submitLock.current = false;
      setSaving(false);
    }

    onSubmitted(cleanBarcode);
  }

  function closeForm() {
    if (!submitLock.current) {
      onClose();
    }
  }

  return (
    <div className="sd-request-overlay">
      <section
        className="sd-request-modal"
        ref={modalRef}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closeForm();
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sd-request-title"
      >
        <header className="sd-request-header">
          <div>
            <h2 id="sd-request-title">
              Request Product Registration
            </h2>
            <p>Send unknown product details to your store owner.</p>
          </div>

          <button
            type="button"
            className="sd-request-close"
            aria-label="Close request form"
            disabled={saving}
            onClick={closeForm}
          >
            <X size={22} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>

          <div className="sd-request-barcode">
            <Barcode size={30} />
            <div>
              <span>Scanned barcode</span>
              <strong>{barcode}</strong>
            </div>
          </div>

          <label className="sd-request-field">
            Suggested product name (optional)

            <input
              value={name}
              maxLength={150}
              disabled={saving || blocked}
              placeholder="Example: Milk 500 ml"
              onChange={event => setName(event.target.value)}
            />
          </label>

          <label className="sd-request-field">
            Additional notes (optional)

            <textarea
              value={notes}
              rows={4}
              maxLength={500}
              disabled={saving || blocked}
              placeholder="Enter brand, package size or other details."
              onChange={event => setNotes(event.target.value)}
            />

            <small>{notes.length}/500 characters</small>
          </label>

          <div className="sd-request-info">
            Only the store owner can register this product
            and configure its price and stock.
          </div>

          {error && (
            <div className="sd-request-error" role="alert">
              {error}
            </div>
          )}

          <footer className="sd-request-actions">

            <button
              type="button"
              className="sd-request-cancel"
              disabled={saving}
              onClick={closeForm}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="sd-request-submit"
              disabled={saving || blocked}
            >
              <Send size={17} />
              {saving ? "Sending..." : "Send Request"}
            </button>

          </footer>
        </form>
      </section>
    </div>
  );
}
