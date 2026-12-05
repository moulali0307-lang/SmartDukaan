import { useSyncExternalStore } from "react";

export type Language = "en" | "te" | "hi";

const KEY = "smart-dukaan-language";
const EVENT = "smart-dukaan-language-change";

const translations = {
  en: {
    dashboard: "Dashboard",
    billing: "Billing / POS",
    products: "Products",
    inventory: "Inventory",
    customers: "Customers",
    suppliers: "Suppliers",
    transactions: "Transactions",
    reports: "Reports & Analytics",
    settings: "Settings",
    mainMenu: "MAIN MENU",
    logout: "Logout",
    search: "Search",
    notifications: "Notifications",
    account: "My Account",
    appearance: "Appearance",
    language: "Language",
    profile: "My Profile & Settings",
    light: "Light Mode",
    dark: "Dark Mode",
    system: "System Default",
  },
  te: {
    dashboard: "\u0C21\u0C3E\u0C37\u0C4D\u0C2C\u0C4B\u0C30\u0C4D\u0C21\u0C4D",
    billing: "\u0C2C\u0C3F\u0C32\u0C4D\u0C32\u0C3F\u0C02\u0C17\u0C4D / POS",
    products: "\u0C09\u0C24\u0C4D\u0C2A\u0C24\u0C4D\u0C24\u0C41\u0C32\u0C41",
    inventory: "\u0C38\u0C4D\u0C1F\u0C3E\u0C15\u0C4D",
    customers: "\u0C35\u0C3F\u0C28\u0C3F\u0C2F\u0C4B\u0C17\u0C26\u0C3E\u0C30\u0C41\u0C32\u0C41",
    suppliers: "\u0C38\u0C30\u0C2B\u0C30\u0C3E\u0C26\u0C3E\u0C30\u0C41\u0C32\u0C41",
    transactions: "\u0C32\u0C3E\u0C35\u0C3E\u0C26\u0C47\u0C35\u0C40\u0C32\u0C41",
    reports: "\u0C28\u0C3F\u0C35\u0C47\u0C26\u0C3F\u0C15\u0C32\u0C41",
    settings: "\u0C38\u0C46\u0C1F\u0C4D\u0C1F\u0C3F\u0C02\u0C17\u0C4D\u0C38\u0C4D",
    mainMenu: "\u0C2A\u0C4D\u0C30\u0C27\u0C3E\u0C28 \u0C2E\u0C46\u0C28\u0C42",
    logout: "\u0C32\u0C3E\u0C17\u0C4D \u0C05\u0C35\u0C41\u0C1F\u0C4D",
    search: "\u0C35\u0C46\u0C24\u0C15\u0C02\u0C21\u0C3F",
    notifications: "\u0C38\u0C42\u0C1A\u0C28\u0C32\u0C41",
    account: "\u0C28\u0C3E \u0C16\u0C3E\u0C24\u0C3E",
    appearance: "\u0C30\u0C42\u0C2A\u0C02",
    language: "\u0C2D\u0C3E\u0C37",
    profile: "\u0C28\u0C3E \u0C2A\u0C4D\u0C30\u0C4A\u0C2B\u0C48\u0C32\u0C4D",
    light: "\u0C32\u0C48\u0C1F\u0C4D \u0C2E\u0C4B\u0C21\u0C4D",
    dark: "\u0C21\u0C3E\u0C30\u0C4D\u0C15\u0C4D \u0C2E\u0C4B\u0C21\u0C4D",
    system: "\u0C38\u0C3F\u0C38\u0C4D\u0C1F\u0C2E\u0C4D",
  },
  hi: {
    dashboard: "\u0921\u0948\u0936\u092C\u094B\u0930\u094D\u0921",
    billing: "\u092C\u093F\u0932\u093F\u0902\u0917 / POS",
    products: "\u0909\u0924\u094D\u092A\u093E\u0926",
    inventory: "\u0938\u094D\u091F\u0949\u0915",
    customers: "\u0917\u094D\u0930\u093E\u0939\u0915",
    suppliers: "\u0906\u092A\u0942\u0930\u094D\u0924\u093F\u0915\u0930\u094D\u0924\u093E",
    transactions: "\u0932\u0947\u0928\u0926\u0947\u0928",
    reports: "\u0930\u093F\u092A\u094B\u0930\u094D\u091F",
    settings: "\u0938\u0947\u091F\u093F\u0902\u0917\u094D\u0938",
    mainMenu: "\u092E\u0941\u0916\u094D\u092F \u092E\u0947\u0928\u0942",
    logout: "\u0932\u0949\u0917 \u0906\u0909\u091F",
    search: "\u0916\u094B\u091C\u0947\u0902",
    notifications: "\u0938\u0942\u091A\u0928\u093E\u090F\u0902",
    account: "\u092E\u0947\u0930\u093E \u0916\u093E\u0924\u093E",
    appearance: "\u0926\u093F\u0916\u093E\u0935\u091F",
    language: "\u092D\u093E\u0937\u093E",
    profile: "\u092E\u0947\u0930\u0940 \u092A\u094D\u0930\u094B\u092B\u093E\u0907\u0932",
    light: "\u0932\u093E\u0907\u091F \u092E\u094B\u0921",
    dark: "\u0921\u093E\u0930\u094D\u0915 \u092E\u094B\u0921",
    system: "\u0938\u093F\u0938\u094D\u091F\u092E",
  },
} as const;

export type TranslationKey =
  keyof typeof translations.en;

export function getLanguage(): Language {
  try {
    const value = localStorage.getItem(KEY);

    if (value === "te" || value === "hi") {
      return value;
    }
  } catch {
    // Use English when storage is unavailable.
  }

  return "en";
}

export function setLanguage(language: Language) {
  localStorage.setItem(KEY, language);
  document.documentElement.lang = language;
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useLanguage() {
  const language = useSyncExternalStore(
    subscribe,
    getLanguage
  );

  const t = (key: TranslationKey) =>
    translations[language][key];

  return { language, t, setLanguage };
}

document.documentElement.lang = getLanguage();

window.addEventListener("storage", () => {
  document.documentElement.lang = getLanguage();
});


export function useText() {
  const { language } = useLanguage();

  return (english: string, telugu: string, hindi: string) => {
    if (language === "te") return telugu;
    if (language === "hi") return hindi;
    return english;
  };
}

