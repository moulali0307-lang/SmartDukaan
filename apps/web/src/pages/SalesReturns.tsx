import ReturnHistory from "../components/sales-returns/ReturnHistory";
import { useRef, useState } from "react";

import {
  Search,
  RotateCcw,
  Package,
  Receipt,
  Wallet,
  AlertCircle,
  CheckCircle,
} from "lucide-react";

import {
  searchReturnInvoices,
  getReturnInvoice,
  previewSalesReturn,
  createSalesReturn,
  formatReturnMoney,
} from "../services/salesReturns.api";

import type {
  ReturnInvoice,
  ReturnInvoiceDetails,
  ReturnItemInput,
  ReturnCondition,
  ReturnPreview,
  CreateReturnInput,
  SalesReturnRecord,
} from "../services/salesReturns.api";

import "./SalesReturns.css";

export default function SalesReturns() {
  const [query, setQuery] = useState("");
  const [invoices, setInvoices] =
    useState<ReturnInvoice[]>([]);

  const [invoice, setInvoice] =
    useState<ReturnInvoiceDetails | null>(null);

  const [selected, setSelected] =
    useState<Record<string, ReturnItemInput>>({});

  const [preview, setPreview] =
    useState<ReturnPreview | null>(null);

  const [receipt, setReceipt] =
    useState<SalesReturnRecord | null>(null);

  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [retryRequired, setRetryRequired] = useState(false);

  const busyRef = useRef(false);

  const requestRef = useRef<CreateReturnInput | null>(null);

  const selectedItems = Object.values(selected);

  const [paymentMethod, setPaymentMethod] =
    useState<CreateReturnInput["refundMethod"]>();

  function showError(err: unknown) {
    setError(
      err instanceof Error
        ? err.message
        : "Something went wrong."
    );
  }

  async function run(task: () => Promise<void>) {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      await task();
    } catch (err) {
      showError(err);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function resetSelection() {
    setSelected({});
    setPreview(null);
    setReceipt(null);
    setReason("");
    setNotes("");
    setRetryRequired(false);
    requestRef.current = null;
  }

  async function handleSearch() {
    if (!query.trim() || retryRequired) return;

    await run(async () => {
      const results =
        await searchReturnInvoices(query);

      setInvoices(results);
      setSearched(true);
    });
  }

  async function selectInvoice(id: string) {
    if (retryRequired) return;

    await run(async () => {
      const result = await getReturnInvoice(id);

      setInvoice(result);
      setPaymentMethod(result.payments.length === 1 ? result.payments[0]?.method : undefined);
      resetSelection();
    });
  }

  function updateItem(
    id: string,
    quantity: string,
    condition: ReturnCondition
  ) {
    if (busy || retryRequired) return;

    setPreview(null);

    setSelected(previous => {
      const next = { ...previous };

      if (!quantity || Number(quantity) === 0) {
        delete next[id];
      } else {
        next[id] = {
          saleItemId: id,
          quantity,
          condition,
        };
      }

      return next;
    });
  }

  async function calculatePreview() {
    if (!invoice || !selectedItems.length) {
      setError("Select at least one product.");
      return;
    }

    if (retryRequired) return;

    setPreview(null);

    await run(async () => {
      const result = await previewSalesReturn({
        saleId: invoice.id,
        items: selectedItems,
      });

      setPreview(result);
    });
  }

  async function submitReturn() {
    if (!invoice || !preview || !paymentMethod) {
      return;
    }

    if (invoice.hasCreditEntries) {
      setError("Credit invoices are not supported yet.");
      return;
    }

    if (reason.trim().length < 3) {
      setError("Enter a valid return reason.");
      return;
    }

    if (!requestRef.current) {
      requestRef.current = {
        saleId: invoice.id,
        items: selectedItems,
        requestId: crypto.randomUUID(),
        refundMethod: paymentMethod,
        reason: reason.trim(),
        ...(notes.trim()
          ? { notes: notes.trim() }
          : {}),
      };
    }

    const payload = requestRef.current;

    await run(async () => {
      setRetryRequired(true);

      const result = await createSalesReturn(payload);

      setReceipt(result);
      setPreview(null);
      setSelected({});
      setInvoice(null);
      setReason("");
      setNotes("");
      setInvoices([]);
      setSearched(false);
      setRetryRequired(false);

      requestRef.current = null;
    });
  }

  return (
    <section className="sr-page sd-signature-workspace">

      <div className="sr-heading">
        <div className="sr-heading-icon">
          <RotateCcw size={26} />
        </div>

        <div>
          <h2>Sales Returns & Refunds</h2>
          <p>Manage customer returns and refund records.</p>
        </div>
      </div>

      {error && (
        <div className="sr-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {retryRequired && (
        <div className="sr-warning">
          Return result is not confirmed.
          Retry the same request before starting another return.
          Do not refresh the page.
        </div>
      )}

      {receipt && (
        <div className="sr-success">
          <CheckCircle size={22} />

          <div>
            <strong>Return recorded successfully</strong>
            <p>{receipt.returnNumber}</p>
            <p>
              Refund amount:{" "}
              {formatReturnMoney(receipt.totalAmount)}
            </p>

            {receipt.refunds.map(refund => (
              <p key={refund.id}>
                {refund.method} {formatReturnMoney(refund.amount)} - {refund.status}
              </p>
            ))}

            <small>
              A pending refund does not mean money
              has been transferred.
            </small>
          </div>
        </div>
      )}

      <div className="sr-panel">

        <h3>
          <Search size={19} />
          Find Original Invoice
        </h3>

        <form
          className="sr-search"
          onSubmit={event => {
            event.preventDefault();
            void handleSearch();
          }}
        >
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Invoice number, customer or phone"
            disabled={busy || retryRequired}
            maxLength={100}
          />

          <button
            className="sr-primary"
            disabled={busy || retryRequired || !query.trim()}
            type="submit"
          >
            <Search size={17} />
            Search
          </button>
        </form>

        {searched && invoices.length === 0 && (
          <div className="sr-empty">
            No matching invoices found.
          </div>
        )}

        {invoices.length > 0 && (
          <div className="sr-invoice-list">
            {invoices.map(item => (
              <button
                key={item.id}
                type="button"
                className="sr-invoice-card"
                disabled={busy || retryRequired}
                onClick={() => void selectInvoice(item.id)}
              >
                <Receipt size={22} />

                <div>
                  <strong>{item.invoiceNumber}</strong>
                  <small>
                    {item.customerName || "Walk-in customer"}
                  </small>
                  <small>
                    {new Date(item.createdAt).toLocaleString("en-IN")}
                  </small>
                </div>

                <strong>
                  {formatReturnMoney(item.totalAmount)}
                </strong>
              </button>
            ))}
          </div>
        )}
      </div>

      {invoice && (
        <div className="sr-workspace">

          <div className="sr-panel">

            <h3>
              <Package size={19} />
              Select Return Products
            </h3>

            <div className="sr-invoice-info">
              <strong>{invoice.invoiceNumber}</strong>

              <span>
                {invoice.customerName || "Walk-in customer"}
              </span>

              <strong>
                {formatReturnMoney(invoice.totalAmount)}
              </strong>
            </div>

            {invoice.hasCreditEntries && (
              <div className="sr-warning">
                Udhaar invoice returns are not supported yet.
              </div>
            )}

            {!invoice.canReturn && (
              <div className="sr-warning">
                All products have already been returned.
              </div>
            )}

            <div className="sr-table-wrap">
              <table className="sr-table">

                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Purchased</th>
                    <th>Returned</th>
                    <th>Available</th>
                    <th>Return Qty</th>
                    <th>Condition</th>
                  </tr>
                </thead>

                <tbody>
                  {invoice.items.map(item => {
                    const current = selected[item.id];

                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.productName}</strong>
                          <small>
                            {formatReturnMoney(item.unitPrice)}
                            {" / "}{item.unit}
                          </small>
                        </td>

                        <td>{item.quantity}</td>
                        <td>{item.returnedQuantity}</td>
                        <td>{item.availableQuantity}</td>

                        <td>
                          <input
                            type="number"
                            min="0"
                            max={item.availableQuantity}
                            step={
                              ["pcs", "dozen"].includes(item.unit)
                                ? "1"
                                : "0.001"
                            }
                            value={current?.quantity ?? ""}
                            placeholder="0"
                            disabled={
                              busy ||
                              retryRequired ||
                              !item.canReturn
                            }
                            onChange={event =>
                              updateItem(
                                item.id,
                                event.target.value,
                                current?.condition ?? "RESELLABLE"
                              )
                            }
                          />
                        </td>

                        <td>
                          <select
                            value={
                              current?.condition ?? "RESELLABLE"
                            }
                            disabled={
                              busy ||
                              retryRequired ||
                              !current
                            }
                            onChange={event =>
                              updateItem(
                                item.id,
                                current?.quantity ?? "",
                                event.target.value as ReturnCondition
                              )
                            }
                          >
                            <option value="RESELLABLE">
                              Resellable
                            </option>
                            <option value="DAMAGED">
                              Damaged
                            </option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              className="sr-primary"
              disabled={
                busy ||
                retryRequired ||
                !selectedItems.length ||
                invoice.hasCreditEntries
              }
              onClick={() => void calculatePreview()}
            >
              Calculate Refund
            </button>
          </div>

          <div className="sr-panel sr-summary">

            <h3>
              <Wallet size={19} />
              Refund Summary
            </h3>

            <div className="sr-summary-row">
              <span>Selected products</span>
              <strong>{selectedItems.length}</strong>
            </div>

            <div className="sr-summary-row">
              <span>Refund first to</span>
              <select aria-label="Preferred refund method"
                value={paymentMethod ?? ""}
                disabled={busy || retryRequired}
                onChange={event => setPaymentMethod(
                  invoice.payments.find(p => p.method === event.target.value)?.method
                )}>
                <option value="" disabled>Select method</option>
                {[...new Set(invoice.payments.map(p => p.method))].map(method =>
                  <option key={method} value={method}>{method}</option>
                )}
              </select>
            </div>

            {preview ? (
              <>
                <div className="sr-summary-row">
                  <span>Subtotal</span>
                  <strong>
                    {formatReturnMoney(preview.subtotal)}
                  </strong>
                </div>

                <div className="sr-summary-row">
                  <span>Discount</span>
                  <strong>
                    -{formatReturnMoney(preview.discountAmount)}
                  </strong>
                </div>

                <div className="sr-summary-row">
                  <span>GST adjustment</span>
                  <strong>
                    {formatReturnMoney(preview.taxAmount)}
                  </strong>
                </div>

                <div className="sr-total">
                  <span>Total Refund</span>
                  <strong>
                    {formatReturnMoney(preview.totalAmount)}
                  </strong>
                </div>
              </>
            ) : (
              <div className="sr-empty">
                Calculate refund to see the final amount.
              </div>
            )}

            <label htmlFor="sr-reason">Return reason</label>

            <textarea
              id="sr-reason"
              value={reason}
              maxLength={500}
              disabled={busy || retryRequired}
              onChange={event => setReason(event.target.value)}
              placeholder="Enter customer return reason"
            />

            <label htmlFor="sr-notes">Additional notes</label>

            <textarea
              id="sr-notes"
              value={notes}
              maxLength={1000}
              disabled={busy || retryRequired}
              onChange={event => setNotes(event.target.value)}
              placeholder="Optional notes"
            />

            {invoice.payments.some(p => p.method === "CASH") && (
              <div className="sr-warning">
                Cash refunds are deducted immediately from the open register.
                Check the receipt before handing over cash.
              </div>
            )}

            <button
              type="button"
              className="sr-primary sr-full"
              disabled={
                busy ||
                !preview ||
                !paymentMethod ||
                invoice.hasCreditEntries ||
                reason.trim().length < 3
              }
              onClick={() => void submitReturn()}
            >
              {busy
                ? "Processing..."
                : retryRequired
                  ? "Retry Same Return"
                  : "Record Return"}
            </button>

            <small>
              Any excess uses remaining original payments in cash, UPI, then card order.
              UPI and card refunds are recorded as pending.
              No automatic payment transfer is performed.
            </small>
          </div>
        </div>
      )}
    <ReturnHistory key={receipt?.id ?? "history"} />
    </section>
  );
}
