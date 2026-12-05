import { useSettingsText } from "../i18n/settings";
import { useLanguage, type Language } from "../i18n/language";
import { useTheme, setTheme, type Theme } from "../hooks/useTheme";
import { useEffect, useState } from "react";
import {
  Store,
  Users,
  Receipt,
  Bell,
  ShieldCheck,
  Database,
  Palette,
  Globe,
  Save,
  Search,
  CheckCircle2,
} from "lucide-react";
import "./settings/Settings.css";

type SettingSection =
  | "store"
  | "users"
  | "billing"
  | "notifications"
  | "security"
  | "backup"
  | "appearance"
  | "regional";

const sections = [
  { id: "store", name: "Store Information", icon: Store, description: "Business details and contact information" },
  { id: "users", name: "Users & Staff", icon: Users, description: "Manage employees and permissions" },
  { id: "billing", name: "Billing & POS", icon: Receipt, description: "Invoices, taxes and payments" },
  { id: "notifications", name: "Notifications", icon: Bell, description: "Manage alerts and reminders" },
  { id: "security", name: "Security", icon: ShieldCheck, description: "Password and account security" },
  { id: "backup", name: "Backup & Export", icon: Database, description: "Manage your business data" },
  { id: "appearance", name: "Appearance", icon: Palette, description: "Customize your application" },
  { id: "regional", name: "Regional Settings", icon: Globe, description: "Country, currency and language" },
] as const;

const defaultSettings: Record<string, string> = {
  storeName: "My Smart Store",
  ownerName: "",
  phone: "",
  email: "",
  address: "",
  gstin: "",
  invoicePrefix: "SD",
  invoiceFooter: "Thank you for shopping with us!",
  taxRate: "0",
  currency: "INR",
  paymentCash: "true",
  paymentUPI: "true",
  paymentCard: "true",
  lowStock: "true",
  salesAlerts: "true",
  expiryAlerts: "true",
  paymentReminders: "true",
  language: "English",
  country: "India",
  dateFormat: "DD/MM/YYYY",
  theme: "Light",
  autoBackup: "true",
};

export default function Settings() {
  const st = useSettingsText();
  const [active, setActive] = useState<SettingSection>("store");
  const [search, setSearch] = useState("");
  const [settings, setSettings] = useState(defaultSettings);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("smart-dukaan-settings");

    if (stored) {
      try {
        setSettings({
          ...defaultSettings,
          ...JSON.parse(stored),
        });
      } catch {
        console.error("Unable to load saved settings.");
      }
    }
  }, []);

  const update = (key: string, value: string) => {
    setSettings((previous) => ({
      ...previous,
      [key]: value,
    }));
    setSaved(false);
  };

  const saveSettings = () => {
    localStorage.setItem(
      "smart-dukaan-settings",
      JSON.stringify(settings)
    );
    setSaved(true);
  };

  const filteredSections = sections.filter((section) =>
    section.name.toLowerCase().includes(search.toLowerCase()) || st(section.name).toLowerCase().includes(search.toLowerCase())
  );

  const inputField = (
    label: string,
    key: string,
    placeholder = "",
    type = "text"
  ) => (
    <label className="sd-field" key={key}>
      <span>{st(label)}</span>
      <input
        type={type}
        value={settings[key] ?? ""}
        placeholder={st(placeholder)}
        onChange={(e) => update(key, e.target.value)}
      />
    </label>
  );

  const selectField = (
    label: string,
    key: string,
    options: string[]
  ) => (
    <label className="sd-field" key={key}>
      <span>{st(label)}</span>
      <select
        value={settings[key] ?? ""}
        onChange={(e) => update(key, e.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );

  const toggleField = (label: string, key: string) => (
    <label className="sd-toggle" key={key}>
      <span>{st(label)}</span>
      <input
        type="checkbox"
        checked={settings[key] === "true"}
        onChange={(e) =>
          update(key, String(e.target.checked))
        }
      />
    </label>
  );

  const currentTheme = useTheme();
  const { language, setLanguage, t } = useLanguage();

  const renderSection = () => {
    switch (active) {
      case "store":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Store Information")}</h3>
              <p>Manage your shop profile and business details.</p>
            </div>
            <div className="sd-form-grid">
              {inputField("Store Name", "storeName", "Enter store name")}
              {inputField("Owner Name", "ownerName", "Enter owner name")}
              {inputField("Phone Number", "phone", "Enter phone number", "tel")}
              {inputField("Email Address", "email", "Enter email", "email")}
              {inputField("GSTIN", "gstin", "Enter GST number")}
              {inputField("Store Address", "address", "Enter complete address")}
            </div>
          </>
        );

      case "users":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Users & Staff")}</h3>
              <p>Manage access to your Smart Dukaan account.</p>
            </div>
            <div className="sd-info-card">
              <Users size={25} />
              <div>
                <strong>Administrator account</strong>
                <p>You are currently using the administrator profile.</p>
              </div>
            </div>
            <p className="sd-coming">Staff accounts, role management and permission controls will be connected to the user management backend.</p>
          </>
        );

      case "billing":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Billing & POS")}</h3>
              <p>Configure invoices, taxes and accepted payment methods.</p>
            </div>
            <div className="sd-form-grid">
              {inputField("Invoice Prefix", "invoicePrefix", "SD")}
              {inputField("Default Tax Rate (%)", "taxRate", "0", "number")}
            </div>
            <div className="sd-subheading">{st("Payment Methods")}</div>
            {toggleField("Cash Payments", "paymentCash")}
            {toggleField("UPI Payments", "paymentUPI")}
            {toggleField("Card Payments", "paymentCard")}
            <div className="sd-subheading">Invoice Footer</div>
            <textarea
              value={settings.invoiceFooter}
              onChange={(e) => update("invoiceFooter", e.target.value)}
              placeholder="Enter invoice footer message"
            />
          </>
        );

      case "notifications":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Notifications")}</h3>
              <p>Choose which business alerts you want to enable.</p>
            </div>
            {toggleField("Low Stock Alerts", "lowStock")}
            {toggleField("Sales Notifications", "salesAlerts")}
            {toggleField("Product Expiry Alerts", "expiryAlerts")}
            {toggleField("Payment Reminders", "paymentReminders")}
          </>
        );

      case "security":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Security & Privacy")}</h3>
              <p>Manage your account protection.</p>
            </div>
            <div className="sd-info-card">
              <ShieldCheck size={25} />
              <div>
                <strong>Administrator security</strong>
                <p>Backend authentication is required for secure password changes and two-factor authentication.</p>
              </div>
            </div>
            <p className="sd-coming">Password management, login history, PIN and two-factor authentication will be implemented with the backend.</p>
          </>
        );

      case "backup":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Backup & Export")}</h3>
              <p>Configure your data backup preferences.</p>
            </div>
            {toggleField("Enable Automatic Backup Preference", "autoBackup")}
            <div className="sd-info-card">
              <Database size={25} />
              <div>
                <strong>Data backup</strong>
                <p>Automatic cloud backups and data restoration require backend storage integration.</p>
              </div>
            </div>
            <p className="sd-coming">Excel, CSV and complete database export will be implemented with the reporting and backup modules.</p>
          </>
        );

      case "appearance":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Appearance")}</h3>
              <p>Customize your application experience.</p>
            </div>
            <label className="sd-field">
  <span>{st("Application Theme")}</span>
  <select
    value={currentTheme}
    onChange={(event) => {
      const value = event.target.value as Theme;
      setTheme(value);
      update("theme", value);
    }}
  >
    <option value="Light">{t("light")}</option>
    <option value="Dark">{t("dark")}</option>
    <option value="System">{t("system")}</option>
  </select>
</label>
          </>
        );

      case "regional":
        return (
          <>
            <div className="sd-section-heading">
              <h3>{st("Regional Settings")}</h3>
              <p>Configure your country and regional preferences.</p>
            </div>
            {selectField("Country", "country", ["India", "United States", "United Kingdom", "United Arab Emirates", "Australia", "Canada"])}
            {selectField("Currency", "currency", ["INR", "USD", "GBP", "AED", "AUD", "CAD"])}
            <label className="sd-field">
  <span>{t("language")}</span>
  <select
    value={language}
    onChange={(event) => {
      const value = event.target.value as Language;
      setLanguage(value);

      const names = {
        en: "English",
        te: "Telugu",
        hi: "Hindi",
      };

      update("language", names[value]);
    }}
  >
    <option value="en">English</option>
    <option value="te">{"\u0C24\u0C46\u0C32\u0C41\u0C17\u0C41"}</option>
    <option value="hi">{"\u0939\u093F\u0928\u094D\u0926\u0940"}</option>
  </select>
</label>
            {selectField("Date Format", "dateFormat", ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"])}
          </>
        );
    }
  };

  const activeSection = sections.find((section) => section.id === active);

  return (
    <div className="sd-settings">
      <div className="sd-settings-top">
        <div>
          <h2>{st("Application Settings")}</h2>
          <p>Manage your store, preferences and account configuration.</p>
        </div>
        <button className="sd-save-button" onClick={saveSettings}>
          <Save size={17} />
          {st("Save Changes")}
        </button>
      </div>

      {saved && (
        <div className="sd-success">
          <CheckCircle2 size={18} />
          Settings saved successfully on this device.
        </div>
      )}

      <div className="sd-settings-layout">
        <aside className="sd-settings-nav">
          <div className="sd-search">
            <Search size={17} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={st("Search settings...")}
            />
          </div>

          <div className="sd-nav-list">
            {filteredSections.map((section) => {
              const Icon = section.icon;

              return (
                <button
                  key={section.id}
                  className={`sd-nav-button ${active === section.id ? "selected" : ""}`}
                  onClick={() => setActive(section.id)}
                >
                  <Icon size={19} />
                  <span>{st(section.name)}</span>
                </button>
              );
            })}
            {filteredSections.length === 0 && (
              <p className="sd-empty">{st("No settings found.")}</p>
            )}
          </div>
        </aside>

        <section className="sd-settings-content">
          <div className="sd-content-title">
            <div>
              <span>{t("settings").toUpperCase()} / {activeSection ? st(activeSection.name).toUpperCase() : ""}</span>
              <h2>{activeSection ? st(activeSection.name) : ""}</h2>
              <p>{activeSection?.description}</p>
            </div>
          </div>

          <div className="sd-settings-form">
            {renderSection()}
          </div>

          <div className="sd-content-footer">
            <span>Changes are stored locally in this browser.</span>
            <button className="sd-save-button" onClick={saveSettings}>
              <Save size={16} />
              {st("Save Changes")}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}



