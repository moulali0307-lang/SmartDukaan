import { useEffect, useRef, useState } from "react";
import { apiRequest, getSharedSessionId } from "../../services/api";

import {
  prepareProductImport,
  submitProductImport,
} from "../../utils/productExcelSubmit";

import {
  loadPendingProductImport,
  savePendingProductImport,
  clearCompletedProductImport,
} from "../../utils/productExcelImportStorage";

import type {
  ProductImportValidation
} from "../../utils/productExcelImportValidation";

interface Props {
  validation: ProductImportValidation | null;
  reading: boolean;
  onBusyChange: (busy: boolean) => void;
  onCompleted: () => void;
}

interface ProfileResponse {
  success: boolean;
  data: {
    id: string;
    role: string;
    store: {
      id: string;
    };
  };
}

export default function ProductExcelImportConfirm({
  validation,
  reading,
  onBusyChange,
  onCompleted,
}: Props) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [completed, setCompleted] = useState(false);

  const lock = useRef(false);
  const mounted = useRef(false);

  const accountRef = useRef<{
    storeId: string;
    userId: string;
    sessionId: ReturnType<typeof getSharedSessionId>;
  } | null>(null);

  useEffect(() => {
    mounted.current = true;
    let active = true;

    async function initialize() {
      try {
        const sessionId = getSharedSessionId();

        if (!sessionId) {
          throw new Error("Please sign in again.");
        }

        const profile = await apiRequest<ProfileResponse>(
          "/api/auth/me"
        );

        if (!active) return;

        if (
          !profile.success ||
          profile.data.role !== "OWNER" ||
          getSharedSessionId() !== sessionId
        ) {
          throw new Error("Owner session required.");
        }

        const account = {
          storeId: profile.data.store.id,
          userId: profile.data.id,
          sessionId,
        };

        accountRef.current = account;

        setPending(
          loadPendingProductImport(account) !== null
        );

        setReady(true);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to verify import account."
          );
        }
      }
    }

    void initialize();

    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    setAcknowledged(false);
  }, [validation]);

  const warningCount =
    validation?.rows.filter(
      row => row.warnings.length > 0
    ).length ?? 0;

  const canImport = Boolean(
    validation?.canImport &&
    validation.invalidRows === 0 &&
    validation.missingBarcodes === 0
  );

  async function handleImport() {
    if (
      lock.current ||
      reading ||
      !ready ||
      completed
    ) return;

    const account = accountRef.current;

    if (!account) return;

    if (!navigator.locks) {
      setError(
        "Secure import requires a browser with Web Locks support."
      );
      return;
    }

    if (
      !window.confirm(
        pending
          ? "Retry the previously saved import?"
          : "Confirm and save these products to your store?"
      )
    ) return;

    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setError("");

    try {
      await navigator.locks.request(
        `sd-import:${account.storeId}:${account.userId}`,
        { mode: "exclusive" },
        async () => {
          function assertSession() {
            if (
              !mounted.current ||
              getSharedSessionId() !== account!.sessionId
            ) {
              throw new Error(
                "Account session changed. Reopen the import dialog."
              );
            }
          }

          assertSession();

          const profile = await apiRequest<ProfileResponse>(
            "/api/auth/me"
          );

          assertSession();

          if (
            !profile.success ||
            profile.data.role !== "OWNER" ||
            profile.data.id !== account.userId ||
            profile.data.store.id !== account.storeId
          ) {
            throw new Error("Import account mismatch.");
          }

          let record = loadPendingProductImport(account);

          if (pending && !record) {
            throw new Error(
              "Previous import is no longer pending. Refresh products."
            );
          }

          if (!pending && record) {
            setPending(true);
            throw new Error(
              "Another import is pending. Review and retry it separately."
            );
          }

          if (!record) {
            if (!validation || !canImport) {
              throw new Error("Product validation required.");
            }

            const submission = prepareProductImport(
              validation,
              acknowledged
            );

            record = savePendingProductImport(
              account,
              submission
            );
          }

          setPending(true);

          assertSession();

          const result = await submitProductImport(
            record.submission
          );

          assertSession();

          clearCompletedProductImport(
            account,
            record.submission.requestId
          );

          setPending(false);
          setCompleted(true);

          window.alert(
            `${result.result.importedCount} products imported successfully.`
          );

          onCompleted();
        }
      );
    } catch (err) {
      if (mounted.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Import result could not be confirmed."
        );
      }
    } finally {
      lock.current = false;

      if (mounted.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  if (completed) {
    return (
      <p role="status">
        Products imported successfully.
      </p>
    );
  }

  return (
    <section className="sd-import-confirm">
      <h3>Confirm Product Import</h3>

      {error && (
        <p role="alert" className="sd-excel-import-error">
          {error}
        </p>
      )}

      {!ready && !error && (
        <p role="status">Verifying owner account...</p>
      )}

      {pending ? (
        <p role="status">
          A previous import is pending. Retry its original
          request to recover the result safely.
        </p>
      ) : (
        <>
          {warningCount > 0 && (
            <label className="sd-import-acknowledge">
              <input
                type="checkbox"
                checked={acknowledged}
                disabled={busy || reading}
                onChange={event =>
                  setAcknowledged(event.target.checked)
                }
              />
              I have reviewed all product warnings.
            </label>
          )}

          <p>
            {canImport
              ? `${validation?.validRows} products ready to import.`
              : "Complete product validation first."}
          </p>
        </>
      )}

      <button
        type="button"
        className="sd-excel-read-button"
        disabled={
          !ready ||
          busy ||
          reading ||
          (!pending && (
            !canImport ||
            (warningCount > 0 && !acknowledged)
          ))
        }
        onClick={() => void handleImport()}
      >
        {busy
          ? "Importing products..."
          : pending
            ? "Retry Previous Import"
            : `Import ${validation?.validRows ?? 0} Products`}
      </button>
    </section>
  );
}