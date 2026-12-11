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
  cities: City[];
};

type Country = {
  id: string;
  name: string;
  launchStates: State[];
};

const API = import.meta.env.VITE_API_URL ||
  "http://localhost:4000";

export default function RegionalAccess({token}: {token: string}) {
  const [countries, setCountries] = useState<Country[]>([]);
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
        const response = await fetch(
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
      const response = await fetch(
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
      const response = await fetch(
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
    <section style={{
      border: "1px solid #d1d5db",
      borderRadius: 14, padding: 20, marginBottom: 20
    }}>
      <div style={{
        border: "1px solid #cbd5e1",
        borderRadius: 16,
        padding: 24,
        marginBottom: 24
      }}>
        <h2>Global Platform Control</h2>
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

            {notice && <p role="status">{notice}</p>}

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

      <h2>Regional Access Control</h2>
      <p>Manage service access for assigned states and cities.</p>
      <p>Blocking a state also restricts its assigned cities.</p>

      <button disabled={busy} onClick={() => setRefresh(v => v + 1)}>
        Refresh regions
      </button>

      {error && <p role="alert">{error}</p>}

      {!countries.length && <p>No regional records loaded.</p>}

      {countries.map(country => (
        <details key={country.id} style={{marginTop: 16}}>
          <summary style={{fontWeight: 700, cursor: "pointer"}}>
            {country.name}
          </summary>

          {!country.launchStates?.length && <p>No states configured.</p>}

          {country.launchStates?.map(state => (
            <div key={state.id} style={{paddingLeft: 16}}>
              {control("states", state)}

              <div style={{paddingLeft: 20}}>
                {state.cities?.map(city => (
                  <div key={city.id}>{control("cities", city)}</div>
                ))}
              </div>
            </div>
          ))}
        </details>
      ))}
    </section>
  );
}
