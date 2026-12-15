import { useState } from "react";
import type { ReactNode } from "react";
import "./RegionalAccordion.css";
import {
  Globe,
  Search,
  ChevronLeft,
  ChevronRight
} from "lucide-react";

import "./CountryDirectory.css";

type Country = {
  id: string;
  name: string;
  code: string;
  currency: string;
  isEnabled: boolean;
  registrationEnabled: boolean;
};

type Props<T extends Country> = {
  countries: T[];
  busy: boolean;
  selectedId: string;
  regionalContent: ReactNode;
  onSelect: (id: string) => void;
  onChange: (
    country: T,
    enabled: boolean,
    registration: boolean
  ) => void;
};

function countryFlag(code: string) {
  const value = code.toUpperCase();

  if (!/^[A-Z]{2}$/.test(value)) {
    return code.toUpperCase();
  }

  return String.fromCodePoint(
    ...Array.from(value).map(
      char => 127397 + char.charCodeAt(0)
    )
  );
}

export default function CountryDirectory<T extends Country>({
  countries,
  busy,
  onChange,
  selectedId,
  onSelect,
  regionalContent
}: Props<T>) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);


  const pageSize = 15;

  const enabled = countries.filter(
    country => country.isEnabled
  ).length;

  const query = search.trim().toLowerCase();

  const filtered = countries
    .filter(country => {
      const matchesSearch =
        `${country.name} ${country.code} ${country.currency}`
          .toLowerCase()
          .includes(query);

      const matchesStatus =
        filter === "all" ||
        (filter === "enabled" && country.isEnabled) ||
        (filter === "disabled" && !country.isEnabled);

      return matchesSearch && matchesStatus;
    })
    .sort((a, b) =>
      Number(b.isEnabled) - Number(a.isEnabled) ||
      a.name.localeCompare(b.name)
    );

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / pageSize)
  );

  const selectedIndex = filtered.findIndex(
    country => country.id === selectedId
  );

  const currentPage = selectedIndex >= 0
    ? Math.floor(selectedIndex / pageSize) + 1
    : Math.min(page, totalPages);

  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const selected = countries.find(
    country => country.id === selectedId
  );

  function confirmChange(
    country: T,
    nextEnabled: boolean,
    nextRegistration: boolean
  ) {
    const confirmed = window.confirm(
      `Update ${country.name}?\n` +
      `Service access: ${nextEnabled ? "ON" : "OFF"}\n` +
      `Country registration: ${nextRegistration ? "ON" : "OFF"}`
    );

    if (confirmed) {
      onChange(
        country,
        nextEnabled,
        nextRegistration
      );
    }
  }

  return (
    <section className="mb-country-pro">
      <div className="mb-cp-heading">
        <div>
          <span className="mb-cp-eyebrow">
            GLOBAL WORKSPACE
          </span>
          <h2>Country Directory</h2>
          <p>
            Manage country availability and registration.
          </p>
        </div>
        <Globe size={26} />
      </div>

      <div className="mb-cp-stats">
        <div>
          <span>Total countries</span>
          <strong>{countries.length}</strong>
        </div>

        <div>
          <span>Enabled</span>
          <strong className="mb-cp-green">{enabled}</strong>
        </div>

        <div>
          <span>Disabled</span>
          <strong>{countries.length - enabled}</strong>
        </div>
      </div>

      {countries.some(
        country => country.isEnabled && country.code !== "IN"
      ) && (
        <div className="mb-cp-warning" role="status">
          India-only configuration needs review.
          Enabled countries outside India:{" "}
          {countries
            .filter(
              country => country.isEnabled &&
                country.code !== "IN"
            )
            .map(country => country.name)
            .join(", ")}
        </div>
      )}

      <div className="mb-cp-toolbar">
        <label className="mb-cp-search">
          <Search size={18} />
          <input
            aria-label="Search countries"
            placeholder="Search country, code or currency..."
            value={search}
            onChange={event => {
              onSelect("");
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>

        <select
          aria-label="Country status"
          value={filter}
          onChange={event => {
            onSelect("");
            setFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="all">All countries</option>
          <option value="enabled">Enabled only</option>
          <option value="disabled">Disabled only</option>
        </select>
      </div>

      <div className="mb-cp-list">
        {visible.map(country => (
          <div
            key={country.id}
            className={
              "mb-ra-country" +
              (selectedId === country.id ? " expanded" : "")
            }
          >
          <div className="mb-ra-row-header">
          <button
            type="button"
            className={
              "mb-cp-row" +
              (selectedId === country.id ? " selected" : "")
            }
            aria-expanded={selectedId === country.id}
            disabled={busy}
            onClick={() => onSelect(
              selectedId === country.id ? "" : country.id
            )}
          >
            <span className="mb-cp-flag" aria-hidden="true">
              {countryFlag(country.code)}
            </span>

            <span className="mb-cp-name">
              <strong>{country.name}</strong>
              <small>
                {country.code} · {country.currency}
              </small>
            </span>

            <span className={
              country.isEnabled
                ? "mb-cp-status enabled"
                : "mb-cp-status disabled"
            }>
              {country.isEnabled ? "Enabled" : "Disabled"}
            </span>

            <ChevronRight
              size={18}
              className="mb-ra-chevron"
            />
          </button>

          <div className="mb-ra-quick-access">
            <button
              type="button"
              role="switch"
              aria-label={`${country.name} service access`}
              aria-checked={country.isEnabled}
              title={`${country.name}: ${country.isEnabled ? "ON" : "OFF"}`}
              className="mb-cp-switch"
              disabled={busy}
              onClick={() => confirmChange(
                country,
                !country.isEnabled,
                false
              )}
            >
              <span />
            </button>

            <small>
              {country.isEnabled ? "ON" : "OFF"}
            </small>
          </div>
          </div>

          {selectedId === country.id && (
            <div className="mb-ra-expanded">
{selected && (
        <div className="mb-cp-detail">
          <div className="mb-cp-detail-heading">
            <span className="mb-cp-flag">
              {countryFlag(selected.code)}
            </span>
            <div>
              <h3>{selected.name}</h3>
              <p>{selected.code} · {selected.currency}</p>
            </div>
          </div>

          <div className="mb-cp-control">
            <div>
              <strong>New shop registration</strong>
              <small>Country-level registration permission</small>
            </div>

            <button
              type="button"
              role="switch"
              aria-label="Country registration"
              aria-checked={selected.registrationEnabled}
              className="mb-cp-switch"
              disabled={busy || !selected.isEnabled}
              onClick={() => confirmChange(
                selected,
                selected.isEnabled,
                !selected.registrationEnabled
              )}
            >
              <span />
            </button>
          </div>

          <p className="mb-cp-note">
            Country permissions do not override global launch,
            staging restrictions or regional access policies.
          </p>
        </div>
      )}
              <div className="mb-ra-regions">
                {regionalContent}
              </div>
            </div>
          )}
          </div>
        ))}

        {!visible.length && (
          <p className="mb-cp-empty">
            {busy ? "Loading countries..." : "No matching countries."}
          </p>
        )}
      </div>

      <div className="mb-cp-pagination">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => {
              onSelect("");
              setPage(currentPage - 1);
            }}
        >
          <ChevronLeft size={16} />
          Previous
        </button>

        <span>
          {currentPage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => {
              onSelect("");
              setPage(currentPage + 1);
            }}
        >
          Next
          <ChevronRight size={16} />
        </button>
      </div>

    </section>
  );
}