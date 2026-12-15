import CountryDirectory from "./CountryDirectory";
import "./UnifiedRegional.css";
import { platformFetch } from "./platformFetch";
import { useEffect, useState } from "react";

type GlobalControl = {
  launchEnabled: boolean;
  registrationOpen: boolean;
  maintenanceMode: boolean;
};

type City = {
  id: string;
  name: string;
  accessBlocked: boolean;
};

type State = {
  id: string;
  name: string;
  accessBlocked: boolean;

};

type Country = {
  id: string;
  name: string;
  code: string;
  currency: string;
  isEnabled: boolean;
  registrationEnabled: boolean;
};

const API =
  typeof window !== "undefined" &&
  window.location.hostname === "mana-business-staging.vercel.app"
    ? ""
    : (import.meta.env.VITE_API_URL || "http://localhost:4000");

export default function RegionalAccess({token}: {token: string}) {
  const [countries, setCountries] = useState<Country[]>([]);

  const [selectedCountryId, setSelectedCountryId] = useState("");
  const [selectedStateId, setSelectedStateId] = useState("");
  const [regionStates, setRegionStates] = useState<State[]>([]);
  const [regionCities, setRegionCities] = useState<City[]>([]);
  const [citySearch, setCitySearch] = useState("");
  const [cityPage, setCityPage] = useState(1);
  const [cityPages, setCityPages] = useState(1);
  const [regionLoading, setRegionLoading] = useState(false);
  const [statesLoading, setStatesLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [globalControl, setGlobalControl] =
    useState<GlobalControl | null>(null);
  const [draft, setDraft] =
    useState<GlobalControl | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await platformFetch(
          `${API}/api/platform/launch`,
          {
            headers: {Authorization: `Bearer ${token}`},
            cache: "no-store",
            signal: controller.signal
          }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load regions");
        }

        if (!controller.signal.aborted) {
          setCountries(result.data.countries ?? []);

          const control = result.data.control ??
            result.data.globalControl ??
            result.data.global;

          if (
            control &&
            typeof control.launchEnabled === "boolean" &&
            typeof control.registrationOpen === "boolean" &&
            typeof control.maintenanceMode === "boolean"
          ) {
            const settings = {
              launchEnabled: control.launchEnabled,
              registrationOpen: control.registrationOpen,
              maintenanceMode: control.maintenanceMode
            };

            setGlobalControl(settings);
            setDraft(settings);
          } else {
            setGlobalControl(null);
            setDraft(null);
          }
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Request failed");
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [token, refresh]);

  useEffect(() => {
    const controller = new AbortController();

    setRegionStates([]);
    setStatesLoading(false);

    if (!selectedCountryId) return;

    setStatesLoading(true);

    platformFetch(
      `${API}/api/platform/launch/countries/${selectedCountryId}/states`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
        cache: "no-store"
      }
    )
      .then(async response => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load states");
        }
        return result.data;
      })
      .then(data => {
        if (!Array.isArray(data)) {
          throw new Error("Invalid state response.");
        }

        if (!controller.signal.aborted) setRegionStates(data);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setStatesLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedCountryId, token, refresh]);

  useEffect(() => {
    const controller = new AbortController();

    setRegionCities([]);
    setRegionLoading(false);

    if (!selectedStateId) return;

    setRegionLoading(true);

    const query = new URLSearchParams({
      page: String(cityPage),
      q: citySearch
    });

    platformFetch(
      `${API}/api/platform/launch/states/${selectedStateId}/cities?${query}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
        cache: "no-store"
      }
    )
      .then(async response => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load cities");
        }
        return result.data;
      })
      .then(data => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(data?.cities)) {
            throw new Error("Invalid city response.");
          }

          setRegionCities(data.cities);
          setCityPages(
            Number.isFinite(data.totalPages)
              ? Math.max(1, data.totalPages)
              : 1
          );
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRegionLoading(false);
      });

    return () => controller.abort();
  }, [selectedStateId, cityPage, citySearch, token, refresh]);

  function selectCountry(id: string) {
    setSelectedCountryId(id);
    setStatesLoading(Boolean(id));
    setRegionLoading(false);
    setError("");
    setNotice("");
    setSelectedStateId("");
    setRegionStates([]);
    setRegionCities([]);
    setCityPage(1);
    setCityPages(1);
    setCitySearch("");
  }

  async function updateCountry(
    country: Country,
    enabled: boolean,
    registration: boolean
  ) {
    if (busy) return;

    const reason = window.prompt(
      `Reason for changing ${country.name} access:`
    )?.trim();

    if (!reason || reason.length < 3 || reason.length > 300) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await platformFetch(
        `${API}/api/platform/launch/countries/${country.id}/access`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            isEnabled: enabled,
            registrationEnabled: enabled && registration,
            reason
          })
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Country update failed");
      }

      const updated = result.data;

      if (
        updated?.id === country.id &&
        typeof updated.isEnabled === "boolean" &&
        typeof updated.registrationEnabled === "boolean"
      ) {
        setCountries(previous =>
          previous.map(item =>
            item.id === country.id
              ? {
                  ...item,
                  isEnabled: updated.isEnabled,
                  registrationEnabled: updated.registrationEnabled
                }
              : item
          )
        );
      }

      if (selectedCountryId !== country.id) {
        selectCountry(country.id);
      }

      setNotice(`${country.name} access updated.`);
      setRefresh(value => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveGlobalControl() {
    if (!draft || !globalControl || busy) return;

    if (reason.trim().length < 3 || reason.trim().length > 300) {
      setError("Enter a reason between 3 and 300 characters.");
      return;
    }

    if (!window.confirm(
      "Update global platform access? This may affect all shops."
    )) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await platformFetch(
        `${API}/api/platform/launch/global`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            ...draft,
            reason: reason.trim()
          })
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Update failed");
      }

      setGlobalControl(draft);
      setReason("");
      setNotice("Platform settings saved successfully.");
      setRefresh(v => v + 1);

    } catch (err) {
      setError(err instanceof Error
        ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function change(
    kind: "states" | "cities",
    item: State | City
  ) {
    if (busy) return;

    const blocked = !item.accessBlocked;
    const reason = window.prompt(
      `${blocked ? "Block" : "Restore"} ${item.name}. Enter reason:`
    )?.trim();

    if (!reason || reason.length < 3 || reason.length > 300) return;

    setBusy(true);
    setError("");

    try {
      const response = await platformFetch(
        `${API}/api/platform/launch/${kind}/${encodeURIComponent(item.id)}/access`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({blocked, reason})
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Update failed");
      }

      setRefresh(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  function control(kind: "states" | "cities", item: State | City) {
    return (
      <div style={{
        display: "flex", alignItems: "center",
        justifyContent: "space-between", gap: 12,
        padding: "12px 0", borderBottom: "1px solid #d1d5db"
      }}>
        <div>
          <strong>{item.name}</strong>
          <div>{item.accessBlocked ? "Blocked" : "Allowed"}</div>
        </div>
        <button
          disabled={busy}
          onClick={() => void change(kind, item)}
          style={{
            padding: "9px 16px", border: 0,
            borderRadius: 8, color: "white",
            background: item.accessBlocked ? "#047857" : "#b91c1c",
            cursor: busy ? "wait" : "pointer"
          }}
        >
          {item.accessBlocked ? "Restore" : "Block"}
        </button>
      </div>
    );
  }

  return (
    <section className="mb-regional-pro mb-unified-regional" style={{
      border: "1px solid #d1d5db",
      borderRadius: 14, padding: 20, marginBottom: 20
    }}>
      {error && (
        <div className="pa-error" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="pa-notice" role="status">
          {notice}
        </div>
      )}

      <details className="mb-ra-global">
        <summary>
          <span>
            <strong>Global Platform Control</strong>
            <small>
              Launch, registration and maintenance
            </small>
          </span>
          <span className="mb-ra-global-status">
            {globalControl
              ? globalControl.launchEnabled
                ? "Launch ON"
                : "Launch OFF"
              : "Unavailable"}
          </span>
        </summary>
<div className="mb-global-control" style={{
        border: "1px solid #cbd5e1",
        borderRadius: 16,
        padding: 24,
        marginBottom: 24
      }}>
        <h2>Platform-wide permissions</h2>
        <p>Manage platform-wide customer access.</p>

        {draft && globalControl ? (
          <>
            {([
              {
                key: "launchEnabled",
                title: "Global Launch",
                description: "Allow eligible shops to access Mana Business."
              },
              {
                key: "registrationOpen",
                title: "New Registrations",
                description: "Allow new shops to register."
              },
              {
                key: "maintenanceMode",
                title: "Maintenance Mode",
                description: "Temporarily restrict customer access."
              }
            ] as const).map(item => (
              <div key={item.key} style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 16,
                padding: "20px 0",
                borderBottom: "1px solid #e2e8f0"
              }}>
                <div>
                  <strong>{item.title}</strong>
                  <p style={{margin: "6px 0"}}>
                    {item.description}
                  </p>
                  <small>
                    Saved status: {globalControl[item.key] ? "ON" : "OFF"}
                  </small>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label={item.title}
                  aria-checked={draft[item.key]}
                  disabled={busy}
                  onClick={() => setDraft(previous =>
                    previous ? {
                      ...previous,
                      [item.key]: !previous[item.key]
                    } : null
                  )}
                  style={{
                    minWidth: 66,
                    padding: "10px 18px",
                    border: 0,
                    borderRadius: 24,
                    fontWeight: 700,
                    color: "white",
                    background: draft[item.key]
                      ? "#059669" : "#64748b",
                    cursor: "pointer"
                  }}
                >
                  {draft[item.key] ? "ON" : "OFF"}
                </button>
              </div>
            ))}

            <label style={{
              display: "block",
              marginTop: 20,
              fontWeight: 600
            }}>
              Reason for change
            </label>

            <input
              value={reason}
              disabled={busy}
              maxLength={300}
              onChange={event => setReason(event.target.value)}
              placeholder="Enter administrative reason"
              style={{
                boxSizing: "border-box",
                width: "100%",
                padding: 12,
                border: "1px solid #cbd5e1",
                borderRadius: 8,
                margin: "10px 0 16px"
              }}
            />

            <button
              disabled={busy || reason.trim().length < 3}
              onClick={() => void saveGlobalControl()}
              style={{
                padding: "12px 24px",
                border: 0,
                borderRadius: 10,
                background: "#2563eb",
                color: "white",
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              {busy ? "Saving..." : "Save Platform Settings"}
            </button>



            <p>
              Subscription verification and shop restrictions
              remain enforced. Live payment settings are unchanged.
            </p>
          </>
        ) : (
          <p role="status">
            Platform settings unavailable. Refresh to try again.
          </p>
        )}
      </div>
      </details>
<CountryDirectory
        countries={countries}
        busy={busy}
        selectedId={selectedCountryId}
        onSelect={selectCountry}
        regionalContent={
          <>
      <h2>State &amp; City Management</h2>
      <p className="mb-selected-region">
        {countries.find(country =>
          country.id === selectedCountryId
        )?.name ?? "Select a country from the directory above."}
      </p>
      <p>Manage service access for assigned states and cities.</p>
      <p>Blocking a state also restricts its assigned cities.</p>

      <button disabled={busy} onClick={() => setRefresh(v => v + 1)}>
        Refresh regions
      </button>



      {!countries.length && <p>No regional records loaded.</p>}

      <div style={{display: "grid", gap: 12, marginTop: 16}}>
        {selectedCountryId && (
          <>
            <h3>State / Province</h3>

            <select
              aria-label="Select state"
              disabled={busy || statesLoading}
              value={selectedStateId}
              onChange={e => {
                setSelectedStateId(e.target.value);
                setCityPages(1);
                setCityPage(1);
                setCitySearch("");
                setRegionCities([]);
              }}
            >
              <option value="">
                {statesLoading ? "Loading states..." : "Select state"}
              </option>
              {regionStates.map(state => (
                <option key={state.id} value={state.id}>
                  {state.name}
                  {state.accessBlocked ? " (Blocked)" : ""}
                </option>
              ))}
            </select>

            {!statesLoading && !regionStates.length && (
              <p role="status">No states available for this country.</p>
            )}

            {regionStates.filter(state =>
              state.id === selectedStateId
            ).map(state => (
              <div key={state.id}>
                {control("states", state)}
              </div>
            ))}
          </>
        )}

        {selectedStateId && (
          <>
            <h3>City / Town</h3>

            <input
              aria-label="Search cities"
              placeholder="Search cities..."
              value={citySearch}
              onChange={e => {
                setCitySearch(e.target.value);
                setCityPage(1);
              }}
            />

            {regionLoading && <p role="status">Loading cities...</p>}

            {!regionLoading && !regionCities.length && (
              <p role="status">No matching cities found.</p>
            )}

            {regionCities.map(city => (
              <div key={city.id}>
                {control("cities", city)}
              </div>
            ))}

            <div style={{display: "flex", gap: 12, alignItems: "center"}}>
              <button
                disabled={cityPage <= 1 || regionLoading}
                onClick={() => setCityPage(page => page - 1)}
              >
                Previous
              </button>

              <span>Page {cityPage} / {cityPages}</span>

              <button
                disabled={cityPage >= cityPages || regionLoading}
                onClick={() => setCityPage(page => page + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </div>

          </>
        }
        onChange={(country, enabled, registration) =>
          void updateCountry(country, enabled, registration)
        }
      />
    </section>
  );
}
