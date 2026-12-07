import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { CircleX, X, Barcode } from "lucide-react";
import { apiRequest } from "../services/api";
import "./ProductRequests.css";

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
  onRejected: () => void;
}

interface RejectionResponse {
  success: boolean;
  data: {
    requestId: string;
    status: "REJECTED";
    rejectionReason: string;
  };
}

export default function ProductRequestRejection({
  request,
  onClose,
  onRejected
}: Props) {

  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");

  const submitLock = useRef(false);
  const mounted = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {

    mounted.current = true;

    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;

    dialog?.showModal();

    return () => {

      mounted.current = false;

      dialog?.close();

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus();
      }
    };

  }, []);

  function closeForm() {
    if (!submitLock.current) onClose();
  }

  async function handleSubmit(event: FormEvent) {

    event.preventDefault();

    if (submitLock.current || blocked) return;

    setError("");

    const cleanReason = reason.trim();

    if (
      cleanReason.length < 3 ||
      cleanReason.length > 500
    ) {
      setError(
        "Rejection reason must contain 3 to 500 characters."
      );
      return;
    }

    if (!window.confirm(
      "Are you sure you want to reject this request?"
    )) {
      return;
    }

    submitLock.current = true;
    setSaving(true);

    try {

      const response = await apiRequest<RejectionResponse>(
        "/api/product-requests/" +
        encodeURIComponent(request.id) +
        "/reject",
        {
          method: "POST",
          body: JSON.stringify({
            reason: cleanReason
          })
        }
      );

      if (
        !response.success ||
        response.data?.requestId !== request.id ||
        response.data?.status !== "REJECTED"
      ) {
        throw new Error("Unexpected rejection response.");
      }

      if (mounted.current) {
        setBlocked(true);
      }

    } catch (err: unknown) {

      if (mounted.current) {

        setBlocked(true);

        setError(
          (err instanceof Error
            ? err.message
            : "Unable to reject request.") +
          " Close this form and refresh before retrying."
        );
      }

      return;

    } finally {

      submitLock.current = false;

      if (mounted.current) {
        setSaving(false);
      }
    }

    if (mounted.current) {
      onRejected();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="sd-pr-rejection-modal"
      aria-labelledby="sd-rejection-title"
      onCancel={event => {
        event.preventDefault();
        closeForm();
      }}
    >

      <div className="sd-pr-approval-heading">

        <div>
          <h2 id="sd-rejection-title">
            Reject Product Request
          </h2>

          <p>Provide a reason for rejecting this request.</p>
        </div>

        <button
          type="button"
          aria-label="Close rejection form"
          disabled={saving}
          onClick={closeForm}
        >
          <X size={20} />
        </button>

      </div>

      <div className="sd-pr-approval-barcode">

        <Barcode size={24} />

        <div>
          <strong>
            {request.suggestedName || "Unknown product"}
          </strong>

          <small>Barcode: {request.barcode}</small>

          <small>
            Requested by: {request.requestedBy.name}
          </small>
        </div>

      </div>

      <form onSubmit={handleSubmit}>

        <label
          className="sd-pr-reason-label"
          htmlFor="sd-rejection-reason"
        >
          Rejection Reason *
        </label>

        <textarea
          id="sd-rejection-reason"
          className="sd-pr-reason-input"
          placeholder="Explain why this request is rejected..."
          required
          autoFocus
          minLength={3}
          maxLength={500}
          rows={5}
          value={reason}
          disabled={saving || blocked}
          onChange={event =>
            setReason(event.target.value)
          }
        />

        <div className="sd-pr-reason-count">
          {reason.length}/500 characters
        </div>

        <div className="sd-pr-rejection-note">
          This reason will be saved with the request.
          No product will be registered.
        </div>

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
            className="sd-pr-reject-button"
            disabled={
              saving ||
              blocked ||
              reason.trim().length < 3
            }
          >
            <CircleX size={17} />

            {saving
              ? "Rejecting..."
              : "Reject Request"}
          </button>

        </div>

      </form>

    </dialog>
  );
}
