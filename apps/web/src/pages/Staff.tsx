import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Users,
  UserPlus,
  UserCheck,
  UserX,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "../services/api";
import "./Staff.css";

type StaffRole = "MANAGER" | "CASHIER" | "STAFF";

interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: StaffRole | "OWNER";
  isActive: boolean;
  createdAt: string;
}

interface StaffResponse {
  success: boolean;
  data: StaffMember[];
}

const initialForm = {
  name: "",
  email: "",
  password: "",
  role: "CASHIER" as StaffRole,
};

export default function Staff() {
  const { userRole, storeId } = useOutletContext<{
    userRole: string;
    storeId?: string;
  }>();

  const [members, setMembers] = useState<StaffMember[]>([]);
  const [form, setForm] = useState(initialForm);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  const lock = useRef(false);

  useEffect(() => {
    if (userRole !== "OWNER" || !storeId) return;

    const controller = new AbortController();

    setLoading(true);
    setError("");

    apiRequest<StaffResponse>("/api/staff", {
      signal: controller.signal,
    })
      .then(response => {
        if (!controller.signal.aborted) {
          setMembers(response.data);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Unable to load staff"
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [userRole, storeId, reload]);

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (lock.current || userRole !== "OWNER") return;

    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await apiRequest("/api/staff", {
        method: "POST",
        body: JSON.stringify(form),
      });

      setForm(initialForm);
      setShowForm(false);
      setNotice("Staff account created successfully.");
      setReload(value => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to create staff"
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function updateStaff(
    member: StaffMember,
    changes: { role?: StaffRole; isActive?: boolean }
  ) {
    if (
      lock.current ||
      userRole !== "OWNER" ||
      member.role === "OWNER"
    ) return;

    if (!window.confirm(
      "Update access for " + member.name + "?"
    )) return;

    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await apiRequest(
        "/api/staff/" + encodeURIComponent(member.id),
        {
          method: "PATCH",
          body: JSON.stringify(changes),
        }
      );

      setNotice("Staff access updated.");
      setReload(value => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update staff"
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!userRole) {
    return <p>Loading account permissions...</p>;
  }

  if (userRole !== "OWNER") {
    return (
      <section className="sds-panel">
        <h2>Access Denied</h2>
        <p>Only store owners can manage staff accounts.</p>
      </section>
    );
  }

  const employees = members.filter(
    member => member.role !== "OWNER"
  );

  const stats = [
    {
      title: "Total Staff",
      value: employees.length,
      icon: Users,
      color: "blue",
    },
    {
      title: "Active Staff",
      value: employees.filter(m => m.isActive).length,
      icon: UserCheck,
      color: "green",
    },
    {
      title: "Managers",
      value: employees.filter(m => m.role === "MANAGER").length,
      icon: ShieldCheck,
      color: "purple",
    },
    {
      title: "Inactive Staff",
      value: employees.filter(m => !m.isActive).length,
      icon: UserX,
      color: "red",
    },
  ];

  return (
    <section className="sds-page">
      <header className="sds-heading">
        <div>
          <h2>Staff Management</h2>
          <p>Manage employees and store access.</p>
        </div>

        <button
          type="button"
          className="sds-primary"
          disabled={busy || loading}
          onClick={() => {
            setForm(initialForm);
            setShowForm(value => !value);
          }}
        >
          <UserPlus size={18} />
          Add Staff
        </button>
      </header>

      <div className="sds-stats">
        {stats.map(stat => {
          const Icon = stat.icon;

          return (
            <article className="sds-panel" key={stat.title}>
              <div className={"sds-icon " + stat.color}>
                <Icon size={22} />
              </div>
              <p>{stat.title}</p>
              <strong>{loading ? "-" : stat.value}</strong>
            </article>
          );
        })}
      </div>

      {error && <div className="sds-error" role="alert">{error}</div>}
      {notice && <div className="sds-success" role="status">{notice}</div>}

      {showForm && (
        <form className="sds-panel sds-form" onSubmit={createStaff}>
          <h3>Create Staff Account</h3>

          <label>
            Employee Name
            <input
              required
              minLength={2}
              maxLength={100}
              value={form.name}
              onChange={e => setForm({
                ...form, name: e.target.value,
              })}
            />
          </label>

          <label>
            Email Address
            <input
              required
              type="email"
              value={form.email}
              onChange={e => setForm({
                ...form, email: e.target.value,
              })}
            />
          </label>

          <label>
            Initial Password
            <input
              required
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              value={form.password}
              onChange={e => setForm({
                ...form, password: e.target.value,
              })}
            />
          </label>

          <label>
            Employee Role
            <select
              value={form.role}
              onChange={e => setForm({
                ...form, role: e.target.value as StaffRole,
              })}
            >
              <option value="MANAGER">Manager</option>
              <option value="CASHIER">Cashier</option>
              <option value="STAFF">Staff</option>
            </select>
          </label>

          <div className="sds-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setForm(initialForm);
                setShowForm(false);
              }}
            >
              Cancel
            </button>

            <button
              className="sds-primary"
              disabled={busy}
              type="submit"
            >
              {busy ? "Saving..." : "Create Account"}
            </button>
          </div>
        </form>
      )}

      <article className="sds-panel">
        <div className="sds-heading">
          <h3>Team Members</h3>

          <button
            type="button"
            disabled={busy || loading}
            onClick={() => setReload(value => value + 1)}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        </div>

        {loading ? (
          <p>Loading staff accounts...</p>
        ) : (
          <div className="sds-table-wrap">
            <table className="sds-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map(member => (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.name}</strong>
                      <small>{member.email}</small>
                    </td>

                    <td>
                      {member.role === "OWNER" ? (
                        <strong>OWNER</strong>
                      ) : (
                        <select
                          aria-label={"Role for " + member.name}
                          disabled={busy}
                          value={member.role}
                          onChange={event => void updateStaff(
                            member,
                            { role: event.target.value as StaffRole }
                          )}
                        >
                          <option value="MANAGER">Manager</option>
                          <option value="CASHIER">Cashier</option>
                          <option value="STAFF">Staff</option>
                        </select>
                      )}
                    </td>

                    <td>
                      <span className={
                        member.isActive
                          ? "sds-status active"
                          : "sds-status inactive"
                      }>
                        {member.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>

                    <td>
                      {member.role === "OWNER" ? (
                        <small>Protected account</small>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void updateStaff(
                            member,
                            { isActive: !member.isActive }
                          )}
                        >
                          {member.isActive ? "Deactivate" : "Activate"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {members.length === 0 && !error && (
              <p>No accounts found.</p>
            )}
          </div>
        )}
      </article>
    </section>
  );
}