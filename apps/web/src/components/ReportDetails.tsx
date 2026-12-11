import { useStoreCurrency } from "../context/StoreCurrencyContext";
import { exportReportPdf } from "../services/reportPdf";
import { useState } from "react";
import { exportReportExcel } from "../services/reportExcel";
import "./ReportDetails.css";

type RecordData = Record<string, unknown>;

interface Props {
  timezone: string;
  data: unknown;
  title: string;
  from: string;
  to: string;
}

function isRecord(value: unknown): value is RecordData {
  return typeof value === "object" &&
    value !== null && !Array.isArray(value);
}

function isScalar(value: unknown) {
  return value === null ||
    ["string", "number", "boolean"].includes(typeof value);
}

function label(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase());
}



function csvCell(value: unknown) {
  let text = value === null || value === undefined
    ? ""
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

  if (
    /^[\s]*[=+\-@]/.test(text) &&
    !/^-?\d+(\.\d+)?$/.test(text)
  ) {
    text = "'" + text;
  }

  return '"' + text.replace(/"/g, '""') + '"';
}

export default function ReportDetails({
  data, title, from, to, timezone,
}: Props) {
  const { money, currency } = useStoreCurrency();
function display(key: string, value: unknown): string {
  if (value === null || value === undefined) {
    return "Unavailable";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (isRecord(value) || Array.isArray(value)) {
    return JSON.stringify(value);
  }

  const text = String(value);

  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const date = new Date(text);

    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString("en-IN", {
        timeZone: timezone,
      });
    }
  }

  if (
    /margin|percentage|taxRate/i.test(key) &&
    /^-?\d+(\.\d+)?$/.test(text)
  ) {
    return `${text}%`;
  }

  if (
    /sales|revenue|amount|cost|price|profit|expense|paid|payment|receivable|payable|outstanding|value|tax|discount|averageBill|collection|flow|balance|purchase/i.test(key) &&
    !/count|orders|items|invoices|products|suppliers|customers|rate|margin|percentage/i.test(key) &&
    /^-?\d+(\.\d+)?$/.test(text)
  ) {
    return money(Number(text));
  }

  return text;
}


  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const sections: {
    name: string;
    rows: RecordData[];
  }[] = [];

  const metrics: {
    key: string;
    value: unknown;
  }[] = [];

  const notes: string[] = [];

  function collect(value: unknown, name = "") {
    if (Array.isArray(value)) {
      if (value.every(item => typeof item === "string")) {
        if (value.length) notes.push(...value);
        return;
      }

      const rows = value.filter(isRecord);

      sections.push({
        name: name || "Report Data",
        rows,
      });

      return;
    }

    if (!isRecord(value)) return;

    for (const [key, item] of Object.entries(value)) {
      if (isScalar(item)) {
        if (/^(id|storeId|userId|customerId|supplierId)$/i.test(key)) {
          continue;
        }

        metrics.push({
          key: name && name !== "summary"
            ? `${name} ${key}`
            : key,
          value: item,
        });
      } else {
        collect(item, key);
      }
    }
  }

  collect(data);

  function columns(rows: RecordData[]) {
    return [...new Set(
      rows.flatMap(row => Object.keys(row))
    )].filter(key =>
      !/^(id|storeId|userId|customerId|supplierId|productId)$/i.test(key)
    );
  }

  async function downloadExcel() {
    if (exporting) return;

    setExporting(true);
    setExportError("");

    try {
      await exportReportExcel({
        currency,
        timezone,
        title,
        from,
        to,
        metrics,
        sections,
        notes,
      });
    } catch (error) {
      console.error("Excel export failed", error);
      setExportError("Unable to download Excel report. Please retry.");
    } finally {
      setExporting(false);
    }
  }

  async function downloadPdf() {
    if (exporting) return;

    setExporting(true);
    setExportError("");

    try {
      const profile = await fetch(
        (import.meta.env.VITE_API_URL ||
          "http://localhost:4000") + "/api/auth/me",
        {
          headers: {
            Authorization: "Bearer " +
              localStorage.getItem("smart-dukaan-token"),
          },
          signal: AbortSignal.timeout(10000),
        }
      );

      if (!profile.ok) {
        throw new Error("Unable to verify store");
      }

      const result = await profile.json();

      const shopName = result.data?.store?.name;

      if (typeof shopName !== "string" || !shopName.trim()) {
        throw new Error("Store name unavailable");
      }

      await exportReportPdf({
        currency,
        timezone,
        title,
        shopName,
        from,
        to,
        metrics,
        sections,
        notes,
      });

    } catch (error) {
      console.error("PDF export failed", error);
      setExportError(
        "Unable to download PDF. Please retry or sign in again."
      );
    } finally {
      setExporting(false);
    }
  }

  function downloadCsv() {
    const lines: string[] = [];

    lines.push(csvCell(title));
    lines.push([csvCell("Currency"), csvCell(currency)].join(","));
    lines.push([csvCell("Timezone"), csvCell(timezone)].join(","));
    lines.push([csvCell("From"), csvCell(from)].join(","));
    lines.push([csvCell("To"), csvCell(to)].join(","));
    lines.push("");

    if (metrics.length) {
      lines.push('"Metric","Value"');

      for (const metric of metrics) {
        lines.push([
          csvCell(label(metric.key)),
          csvCell(metric.value),
        ].join(","));
      }
    }

    for (const section of sections) {
      const keys = columns(section.rows);

      lines.push("");
      lines.push(csvCell(label(section.name)));
      lines.push(keys.map(key => csvCell(label(key))).join(","));

      for (const row of section.rows) {
        lines.push(keys.map(key => csvCell(row[key])).join(","));
      }
    }

    if (notes.length) {
      lines.push("");
      lines.push('"Notes"');

      for (const note of notes) {
        lines.push(csvCell(note));
      }
    }

    const blob = new Blob(
      ["\uFEFF" + lines.join("\r\n")],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      title.toLowerCase().replace(/[^a-z0-9]+/g, "-") +
      "-" + from + "-" + to + ".csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="rd-report">
      {exportError && <div role="alert" className="rpt-error">{exportError}</div>}
      <div className="rd-print-heading">
        <h2>Mana Business</h2>
        <h3>{title}</h3>
        <p>Currency: {currency} | Timezone: {timezone}</p>
      </div>

      <div className="rd-toolbar">
        <span>
          {title === "Inventory Report" ||
           title === "Outstanding Balances"
            ? "Current balances / inventory"
            : `${from} to ${to}`}
        </span>

        <div className="rd-actions">
          <button
            className="rd-pdf-button"
            disabled={exporting}
            onClick={downloadPdf}>
            Download PDF
          </button>
          <button
            className="rd-excel-button"
            disabled={exporting}
            onClick={downloadExcel}>
            {exporting ? "Preparing Excel..." : "Download Excel"}
          </button>
          <button onClick={downloadCsv}>
            Download CSV
          </button>

          <button onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </div>
      </div>

      {metrics.length > 0 && (
        <div className="rd-metrics">
          {metrics.map((metric, index) => (
            <article key={index}>
              <span>{label(metric.key)}</span>
              <strong>
                {display(metric.key, metric.value)}
              </strong>
            </article>
          ))}
        </div>
      )}

      {sections.map((section, index) => {
        const keys = columns(section.rows);

        return (
          <section className="rd-section" key={index}>
            <h3>{label(section.name)}</h3>

            {section.rows.length === 0 ? (
              <p className="rd-empty">No records found.</p>
            ) : (
              <div className="rd-table-wrap">
                <table>
                  <thead>
                    <tr>
                      {keys.map(key => (
                        <th key={key}>{label(key)}</th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {section.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {keys.map(key => (
                          <td key={key}>
                            {display(key, row[key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {notes.length > 0 && (
        <div className="rd-notes">
          <h3>Report Notes</h3>
          {notes.map((note, index) => (
            <p key={index}>{note}</p>
          ))}
        </div>
      )}

      {!metrics.length && !sections.length && !notes.length && (
        <p className="rd-empty">No report data available.</p>
      )}
    </div>
  );
}
