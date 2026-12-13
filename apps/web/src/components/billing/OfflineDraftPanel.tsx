import { useEffect, useRef, useState } from "react";
import {
  createOfflineDraft,
  getOfflineDrafts,
  deleteOfflineDraft
} from "../../services/offline/offlineSales";

import type {
  OfflineSaleDraft,
  OfflineSaleItem
} from "../../services/offline/offlineSales";

import {
  getSharedSessionId,
  getAccessToken
} from "../../services/api";

import "./OfflineDraftPanel.css";

interface Props {
  storeId: string;
  userId: string;
  items: OfflineSaleItem[];
  disabled: boolean;
  onRestore: (items: OfflineSaleItem[]) => Promise<void>;
}

export default function OfflineDraftPanel({
  storeId,
  userId,
  items,
  disabled,
  onRestore
}: Props) {

  const [drafts, setDrafts] =
    useState<OfflineSaleDraft[]>([]);

  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState("");
  const [online, setOnline] = useState(navigator.onLine);

  const lock = useRef(false);
  const session = useRef(getSharedSessionId());

  function assertSession() {
    if (
      !getAccessToken() ||
      session.current !== getSharedSessionId()
    ) {
      throw new Error("Account session changed.");
    }
  }

  useEffect(() => {
    let active = true;

    const update = () => setOnline(navigator.onLine);

    window.addEventListener("online", update);
    window.addEventListener("offline", update);

    getOfflineDrafts(storeId, userId)
      .then(data => {
        if (
          active &&
          session.current === getSharedSessionId()
        ) {
          setDrafts(data);
        }
      })
      .catch(() => {
        if (active) {
          setMessage("Local draft storage unavailable.");
        }
      });

    return () => {
      active = false;
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [storeId, userId]);

  async function refresh() {
    assertSession();

    const data = await getOfflineDrafts(storeId, userId);

    assertSession();
    setDrafts(data);
  }

  async function run(action: () => Promise<void>) {
    if (lock.current || disabled) return;

    lock.current = true;
    setBusy(true);
    setMessage("");

    try {
      assertSession();
      await action();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to manage draft."
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function save() {
    await run(async () => {
      if (!items.length) return;

      const existing = await getOfflineDrafts(
        storeId,
        userId
      );

      assertSession();

      const signature = (rows: OfflineSaleItem[]) =>
        JSON.stringify(
          [...rows].sort((a, b) =>
            a.productId.localeCompare(b.productId)
          )
        );

      if (existing.some(draft =>
        draft.status === "DRAFT" &&
        signature(draft.items) === signature(items)
      )) {
        setMessage("An identical cart is already saved.");
        await refresh();
        return;
      }

      await createOfflineDraft(storeId, userId, items);

      await refresh();

      setMessage(
        "Cart saved locally. No sale or payment recorded."
      );
    });
  }

  async function restore(draft: OfflineSaleDraft) {
    await run(async () => {
      if (!navigator.onLine) {
        throw new Error("Reconnect to verify product details.");
      }

      if (items.length > 0) {
        throw new Error("Clear or save the current cart first.");
      }

      if (draft.status !== "DRAFT") return;

      await onRestore(draft.items);

      assertSession();

      setMessage(
        "Cart restored. Review current prices and discount. " +
        "Delete the saved draft after successful checkout."
      );
    });
  }

  async function remove(draft: OfflineSaleDraft) {
    if (!window.confirm("Delete this saved cart?")) return;

    await run(async () => {
      await deleteOfflineDraft(
        storeId,
        userId,
        draft.id
      );

      await refresh();
      setMessage("Saved draft deleted.");
    });
  }

  return (
    <section className="sd-offline-panel">
      <div className="sd-offline-heading">
        <strong>Saved Billing Drafts</strong>
        <span>{online ? "Online" : "Offline"}</span>
      </div>

      <p>
        Save product quantities locally.
        Drafts are not completed sales.
      </p>

      <div className="sd-offline-actions">
        <button
          type="button"
          disabled={disabled || busy || !items.length}
          onClick={() => void save()}
        >
          Save Cart Draft
        </button>

        <button
          type="button"
          onClick={() => setExpanded(value => !value)}
          aria-expanded={expanded}
        >
          Saved Drafts ({drafts.length})
        </button>
      </div>

      {message && (
        <p role="status">{message}</p>
      )}

      {expanded && (
        <div className="sd-offline-list">
          {!drafts.length && <p>No saved drafts.</p>}

          {drafts.map(draft => (
            <article key={draft.id}>
              <strong>
                {draft.items.length} products
              </strong>

              <small>
                {new Date(draft.createdAt).toLocaleString()}
              </small>

              <small>{draft.status}</small>

              <div className="sd-offline-actions">
                <button
                  type="button"
                  disabled={
                    disabled || busy || !online ||
                    draft.status !== "DRAFT"
                  }
                  onClick={() => void restore(draft)}
                >
                  Restore
                </button>

                <button
                  type="button"
                  disabled={
                    disabled || busy ||
                    draft.status !== "DRAFT"
                  }
                  onClick={() => void remove(draft)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}