import ProductExcelImportConfirm from "./ProductExcelImportConfirm";
import ProductExcelImportPreview from "./ProductExcelImportPreview";
import {
  assignProductImportBarcodes
} from "../../utils/productExcelBarcodeAssignment";
import {
  validateProductExcelImport
} from "../../utils/productExcelImportValidation";

import type {
  ProductImportValidation
} from "../../utils/productExcelImportValidation";
import { readProductExcel } from "../../utils/productExcelReader";
import type { ExcelProductRow } from "../../utils/productExcelReader";
import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import "./ProductExcelImportDialog.css";

interface Props {
  onClose: () => void;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export default function ProductExcelImportDialog({
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [rows, setRows] = useState<ExcelProductRow[]>([]);
  const [validation, setValidation] =
    useState<ProductImportValidation | null>(null);
  const [generatedBarcodes, setGeneratedBarcodes] =
    useState(0);
  const [importing, setImporting] = useState(false);
  const importLock = useRef(false);
  const readLock = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    dialog.showModal();

    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  function selectFile(selected: File | undefined) {
    if (readLock.current || importLock.current) return;

    setRows([]); setValidation(null); setGeneratedBarcodes(0);
    setError("");
    setFile(null);

    if (inputRef.current) {
      inputRef.current.value = "";
    }

    if (!selected) return;

    if (!selected.name.toLowerCase().endsWith(".xlsx")) {
      setError("Only .xlsx Excel files are supported.");
      return;
    }

    if (selected.size === 0) {
      setError("The selected file is empty.");
      return;
    }

    if (selected.size > MAX_FILE_SIZE) {
      setError("Maximum file size is 5 MB.");
      return;
    }

    setFile(selected);
  }

  function removeFile() {
    if (readLock.current || importLock.current) return;

    setRows([]); setValidation(null); setGeneratedBarcodes(0);
    setFile(null);
    setError("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  async function handleReadFile() {
    if (!file || readLock.current || importLock.current) return;

    readLock.current = true;
    setReading(true);
    setError("");
    setRows([]); setValidation(null); setGeneratedBarcodes(0);

    try {
      const result = await readProductExcel(file);
      const checked = await validateProductExcelImport(result);
      if (checked.canImport) {
        const assigned =
          await assignProductImportBarcodes(checked);

        if (mounted.current) {
          setValidation(assigned);
          setGeneratedBarcodes(assigned.generatedBarcodes);
        }
      } else if (mounted.current) {
        setValidation(checked);
      }

      if (mounted.current) {
        setRows(result);
      }
    } catch (err) {
      if (mounted.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to read Excel file."
        );
      }
    } finally {
      readLock.current = false;

      if (mounted.current) {
        setReading(false);
      }
    }
  }

  function handleClose() {
    if (!readLock.current && !importLock.current) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="sd-excel-import-dialog"
      aria-labelledby="sd-excel-import-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
    >
      <header className="sd-excel-import-header">
        <div>
          <h2 id="sd-excel-import-title">
            Import Products
          </h2>
          <p>Upload your Mana Business Excel template.</p>
        </div>

        <button
          type="button"
          className="sd-excel-close"
          aria-label="Close import dialog"
          onClick={handleClose} disabled={reading || importing}
        >
          <X size={22} />
        </button>
      </header>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx"
        hidden
        onChange={(event) => {
          selectFile(event.target.files?.[0]);
        }}
      />

      {!file ? (
        <button
          type="button"
          className={`sd-excel-dropzone ${
            dragging ? "is-dragging" : ""
          }`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);

            if (event.dataTransfer.files.length !== 1) {
              setError("Select one Excel file at a time.");
              return;
            }

            selectFile(event.dataTransfer.files[0]);
          }}
        >
          <Upload size={34} />
          <strong>Drag and drop your Excel file</strong>
          <span>or click to browse files</span>
          <small>.xlsx only - Maximum 5 MB</small>
        </button>
      ) : (
        <div className="sd-excel-selected-file">
          <FileSpreadsheet size={32} />

          <div className="sd-excel-file-details">
            <strong>{file.name}</strong>
            <small>
              {(file.size / 1024).toFixed(1)} KB
            </small>
          </div>

          <button
            type="button"
            className="sd-excel-close"
            aria-label="Remove selected file"
            onClick={removeFile} disabled={reading || importing}
          >
            <X size={20} />
          </button>
        </div>
      )}

      {error && (
        <p className="sd-excel-import-error" role="alert">
          {error}
        </p>
      )}

      <div className="sd-excel-import-instructions">
        <strong>Before importing</strong>
        <ul>
          <li>Use the Mana Business Excel template.</li>
          <li>Maximum 1000 products per file.</li>
          <li>Keep SKU and barcode values as text.</li>
          <li>Leave barcode blank for automatic generation.</li>
          <li>Do not include formulas or macros.</li>
        </ul>
      </div>

      {file && (
        <p role="status" className="sd-excel-file-status">
          {reading
            ? "Reading Excel file..."
            : rows.length > 0
              ? `${rows.length} products detected. Validation pending.`
              : "File selected. Click Read Excel File."}
        </p>
      )}

      {rows.length > 0 && (
        <div className="sd-excel-read-summary" role="status">
          <strong>{rows.length} products detected</strong>
          <span>Data loaded successfully.</span>
          <small>No products have been saved yet.</small>
        </div>
      )}

      <footer className="sd-excel-import-footer">
        <button
          type="button"
          className="sd-excel-read-button"
          disabled={!file || reading || importing}
          onClick={handleReadFile}
        >
          {reading ? "Reading..." : "Read Excel File"}
        </button>
        <button
          type="button"
          onClick={handleClose} disabled={reading || importing}
        >
          Cancel
        </button>
      </footer>
          {validation && (
        <section
          aria-live="polite"
          className="sd-import-validation-summary"
        >
          <h3>Validation Results</h3>

          <div className="sd-import-validation-grid">
            <div>
              <span>Total Products</span>
              <strong>{validation.totalRows}</strong>
            </div>

            <div className="sd-import-valid">
              <span>Valid Products</span>
              <strong>{validation.validRows}</strong>
            </div>

            <div className="sd-import-invalid">
              <span>Invalid Products</span>
              <strong>{validation.invalidRows}</strong>
            </div>

            <div className="sd-import-warning">
              <span>Warnings</span>
              <strong>{validation.warningRows}</strong>
            </div>
          </div>

          <p>
            Automatic barcodes required:{" "}
            {validation.missingBarcodes}
          </p>

          <p className="sd-import-valid">
            Automatically generated barcodes:{" "}
            {generatedBarcodes}
          </p>

          {validation.invalidRows > 0 ? (
            <p className="sd-import-invalid">
              Resolve all invalid product rows before importing.
            </p>
          ) : (
            <p className="sd-import-valid">
              Preliminary validation completed successfully.
            </p>
          )}
        </section>
      )}
      {validation && (
        <div className="sd-import-preview-container">
          <ProductExcelImportPreview
            validation={validation}
          />
        </div>
      )}
          <ProductExcelImportConfirm
        validation={validation}
        reading={reading}
        onBusyChange={busy => {
          importLock.current = busy;
          setImporting(busy);
        }}
        onCompleted={() => {
          window.location.reload();
        }}
      />
    </dialog>
  );
}