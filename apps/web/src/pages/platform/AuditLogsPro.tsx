import { useState } from "react";
import {
  ShieldCheck,
  Activity,
  Users,
  Globe,
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  Clock,
  X
} from "lucide-react";

import "./AuditLogsPro.css";

export type AuditRecord = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  createdAt: string;
  admin: { name: string };
};

type Props = {
  logs: AuditRecord[];
  busy: boolean;
  error: string;
};

function readable(value: string) {
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function category(action: string) {
  if (/LOGIN|LOGOUT|PASSWORD|AUTH|BOOTSTRAP/i.test(action)) {
    return "Authentication";
  }

  if (/COUNTRY|STATE|CITY|REGIONAL|LAUNCH/i.test(action) &&
      !/PRICE|TAX/i.test(action)) {
    return "Regional access";
  }

  if (/PRICE|PRICING/i.test(action)) {
    return "Pricing";
  }

  if (/TAX/i.test(action)) {
    return "Tax configuration";
  }

  if (/TRIAL|SUBSCRIPTION|RENEWAL/i.test(action)) {
    return "Subscription";
  }

  if (/STORE|SHOP/i.test(action)) {
    return "Shop management";
  }

  return "Other activity";
}

function csvCell(value: unknown) {
  let text = String(value ?? "");

  // Prevent spreadsheet formula execution.
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) ||
      /^[\t\r\n]/.test(text)) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

function localDate(value: string) {
  const date = new Date(value);

  return Number.isFinite(date.getTime())
    ? date.toLocaleString()
    : "Unavailable";
}

export default function AuditLogsPro({
  logs,
  busy,
  error
}: Props) {
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("all");
  const [administrator, setAdministrator] = useState("all");
  const [group, setGroup] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selectedId, setSelectedId] = useState("");

  const actions = Array.from(
    new Set(logs.map(log => log.action))
  ).sort();

  const administrators = Array.from(
    new Set(logs.map(log => log.admin.name))
  ).sort();

  const categories = Array.from(
    new Set(logs.map(log => category(log.action)))
  ).sort();

  const invalidRange = Boolean(from && to && from > to);

  const startTime = from
    ? new Date(`${from}T00:00:00`).getTime()
    : -Infinity;

  const endDate = to
    ? new Date(`${to}T00:00:00`)
    : null;

  if (endDate) {
    endDate.setDate(endDate.getDate() + 1);
  }

  const endTime = endDate
    ? endDate.getTime()
    : Infinity;

  const filtered = invalidRange ? [] : logs.filter(log => {
    const time = new Date(log.createdAt).getTime();

    const text = [
      log.action,
      readable(log.action),
      log.admin.name,
      log.entityType,
      log.entityId ?? "",
      category(log.action)
    ].join(" ").toLowerCase();

    return (
      text.includes(search.trim().toLowerCase()) &&
      (action === "all" || log.action === action) &&
      (administrator === "all" ||
        log.admin.name === administrator) &&
      (group === "all" || category(log.action) === group) &&
      time >= startTime &&
      time < endTime
    );
  });

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);

  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const selected = filtered.find(log => log.id === selectedId);

  const available = !busy && !error;

  function resetFilters() {
    setSearch("");
    setAction("all");
    setAdministrator("all");
    setGroup("all");
    setFrom("");
    setTo("");
    setPage(1);
    setSelectedId("");
  }

  function exportCsv() {
    if (!available || !filtered.length) return;

    // Export only the displayed administrative fields.
    // Do not export raw metadata, credentials or tokens.
    const rows = [
      [
        "Timestamp UTC",
        "Action",
        "Category",
        "Administrator",
        "Entity type"
      ],
      ...filtered.map(log => [
        new Date(log.createdAt).toISOString(),
        log.action,
        category(log.action),
        log.admin.name,
        log.entityType
      ])
    ];

    const csv = rows
      .map(row => row.map(csvCell).join(","))
      .join("\r\n");

    const blob = new Blob(
      ["\uFEFF", csv],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      `mana-business-audit-${new Date().toISOString().slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const stats = [
    {
      label: "Loaded activities",
      value: logs.length,
      icon: Activity
    },
    {
      label: "Admin logins",
      value: logs.filter(log =>
        log.action === "PLATFORM_LOGIN"
      ).length,
      icon: ShieldCheck
    },
    {
      label: "Administrators",
      value: administrators.length,
      icon: Users
    },
    {
      label: "Regional activities",
      value: logs.filter(log =>
        category(log.action) === "Regional access"
      ).length,
      icon: Globe
    }
  ];

  return (
    <section className="mb-al-pro">
      <header className="mb-al-hero">
        <div>
          <small>PLATFORM SECURITY CENTER</small>
          <h1>Audit Logs & Activity</h1>
          <p>Monitor administrative actions and configuration changes.</p>
        </div>
        <ShieldCheck size={46} />
      </header>

      <div className="mb-al-scope">
        <ShieldCheck size={19} />
        <div>
          <strong>Read-only administrative activity</strong>
          <p>
            Showing up to 100 recent records.
            Statistics and filters apply only to loaded records.
          </p>
        </div>
      </div>

      <div className="mb-al-stats">
        {stats.map(item => {
          const Icon = item.icon;

          return (
            <article key={item.label}>
              <div className="mb-al-icon">
                <Icon size={23} />
              </div>
              <small>{item.label}</small>
              <strong>
                {available ? item.value.toLocaleString() : "-"}
              </strong>
            </article>
          );
        })}
      </div>

      <section className="mb-al-panel">
        <div className="mb-al-heading">
          <div>
            <h2>Activity directory</h2>
            <p>Search, inspect and export recent audit records.</p>
          </div>

          <button
            type="button"
            className="mb-al-primary"
            disabled={!available || !filtered.length}
            onClick={exportCsv}
          >
            <Download size={17} />
            Export CSV
          </button>
        </div>

        <div className="mb-al-search">
          <Search size={19} />
          <input
            aria-label="Search audit records"
            placeholder="Search action, administrator or entity..."
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              setPage(1);
              setSelectedId("");
            }}
          />
        </div>

        <div className="mb-al-filters">
          <label>
            Action
            <select
              value={action}
              onChange={event => {
                setAction(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All actions</option>
              {actions.map(value => (
                <option key={value} value={value}>
                  {readable(value)}
                </option>
              ))}
            </select>
          </label>

          <label>
            Administrator
            <select
              value={administrator}
              onChange={event => {
                setAdministrator(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All administrators</option>
              {administrators.map(value => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>

          <label>
            Category
            <select
              value={group}
              onChange={event => {
                setGroup(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All categories</option>
              {categories.map(value => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>

          <label>
            From date
            <input
              type="date"
              value={from}
              onChange={event => {
                setFrom(event.target.value);
                setPage(1);
              }}
            />
          </label>

          <label>
            To date
            <input
              type="date"
              value={to}
              onChange={event => {
                setTo(event.target.value);
                setPage(1);
              }}
            />
          </label>

          <label>
            Rows per page
            <select
              value={pageSize}
              onChange={event => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
            >
              <option value={15}>15 records</option>
              <option value={25}>25 records</option>
              <option value={50}>50 records</option>
            </select>
          </label>
        </div>

        <div className="mb-al-results">
          <span>
            {available
              ? `${filtered.length} matching records`
              : "Audit records unavailable or loading"}
          </span>

          <button type="button" onClick={resetFilters}>
            Reset filters
          </button>
        </div>

        {invalidRange && (
          <div className="mb-al-empty" role="alert">
            From date must not be later than To date.
          </div>
        )}

        {!available ? (
          <div className="mb-al-empty" role="status">
            {busy
              ? "Loading administrative activity..."
              : "Unable to load audit records. Refresh to retry."}
          </div>
        ) : (
          <>
            <div className="pa-table-scroll">
              <table className="pa-table mb-al-table">
                <thead>
                  <tr>
                    <th>Activity</th>
                    <th>Administrator</th>
                    <th>Entity</th>
                    <th>Date & time</th>
                    <th>Details</th>
                  </tr>
                </thead>

                <tbody>
                  {visible.map(log => (
                    <tr key={log.id}>
                      <td>
                        <strong>{readable(log.action)}</strong>
                        <small>{category(log.action)}</small>
                      </td>
                      <td>{log.admin.name}</td>
                      <td>{readable(log.entityType)}</td>
                      <td>{localDate(log.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="mb-al-detail-button"
                          onClick={() => setSelectedId(log.id)}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}

                  {!visible.length && (
                    <tr>
                      <td colSpan={5}>
                        <div className="mb-al-empty">
                          {logs.length
                            ? "No matching audit records."
                            : "No administrative activity found."}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mb-al-pagination">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft size={17} /> Previous
              </button>

              <span>Page {currentPage} of {pages}</span>

              <button
                type="button"
                disabled={currentPage >= pages}
                onClick={() => setPage(currentPage + 1)}
              >
                Next <ChevronRight size={17} />
              </button>
            </div>

            {selected && (
              <section className="mb-al-detail">
                <div className="mb-al-heading">
                  <h2>Activity details</h2>
                  <button
                    type="button"
                    aria-label="Close activity details"
                    onClick={() => setSelectedId("")}
                  >
                    <X size={19} />
                  </button>
                </div>

                <div className="mb-al-detail-grid">
                  {[
                    ["Action", selected.action],
                    ["Category", category(selected.action)],
                    ["Administrator", selected.admin.name],
                    ["Entity type", selected.entityType],
                    ["Entity ID", selected.entityId ?? "Not recorded"],
                    ["Audit reference", selected.id],
                    ["Local timestamp", localDate(selected.createdAt)],
                    ["UTC timestamp", new Date(selected.createdAt).toISOString()]
                  ].map(([label, value]) => (
                    <div key={label}>
                      <small>{label}</small>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>

                <p>
                  Before/after metadata is not provided by
                  the current audit API.
                </p>
              </section>
            )}
          </>
        )}

        <div className="mb-al-footer">
          <Clock size={17} />
          Dates use your device timezone.
          CSV timestamps use UTC.
          Export includes filtered records, not the entire audit history.
        </div>
      </section>
    </section>
  );
}