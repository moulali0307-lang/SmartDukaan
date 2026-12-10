import {
  createContext,
  useContext,
  useMemo,
  type ReactNode
} from "react";

interface CurrencyContextValue {
  currency: string;
  country: string;
  storeId: string;
  money: (amount: number | string) => string;
}

const CurrencyContext =
  createContext<CurrencyContextValue | null>(null);

interface ProviderProps {
  currency: string;
  country: string;
  storeId: string;
  children: ReactNode;
}

export function StoreCurrencyProvider({
  currency,
  country,
  storeId,
  children
}: ProviderProps) {

  const value = useMemo(() => {

    const code = currency.trim().toUpperCase();

    const locales: Record<string, string> = {
      INR: "en-IN",
      USD: "en-US",
      GBP: "en-GB",
      SAR: "en-US",
      AED: "en-US",
      CAD: "en-CA",
      AUD: "en-AU",
      EUR: "en-IE",
      JPY: "ja-JP",
      SGD: "en-SG",
      QAR: "en-US",
      KWD: "en-US",
      BHD: "en-US",
      OMR: "en-US",
      PKR: "en-PK",
      BDT: "en-BD",
      ZAR: "en-ZA"
    };

    const formatter = new Intl.NumberFormat(
      locales[code] || "en-US",
      {
        style: "currency",
        currency: code
      }
    );

    return {
      currency: code,
      country,
      storeId,
      money: (amount: number | string) =>
        formatter.format(Number(amount))
    };

  }, [currency, country, storeId]);

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useStoreCurrency() {
  const context = useContext(CurrencyContext);

  if (!context) {
    throw new Error("Store currency context unavailable");
  }

  return context;
}
