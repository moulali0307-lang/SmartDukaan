import {
  captureOfflineCash,
  offlineCashCaptureEnabled
} from "../services/offline/offlineCashCapture";

import {
  getAccessToken as getOfflineAccessToken
} from "../services/api";

import OfflineCashPanel from "../components/billing/OfflineCashPanel";
import {
  cacheProducts,
  searchCachedProducts
} from "../services/offline/productCache";

import {
  beginCheckout,
  getPendingCheckout,
  acknowledgeConfirmedSale
} from "../services/checkoutJournal";

import type {
  PendingCheckout
} from "../services/checkoutJournal";

import OfflineDraftPanel from "../components/billing/OfflineDraftPanel";
import { getSharedSessionId } from "../services/api";
import { useStoreCurrency } from "../context/StoreCurrencyContext";
import "./PremiumCatalog.css";
import ProductImage from "../components/products/ProductImage";
import "./PremiumPOS.css";
import ReceiptActions from "../components/billing/ReceiptActions";
import { Link as RequestHistoryLink } from "react-router-dom";
import ProductRequestForm from "./ProductRequestForm";
import UnknownBarcodeRegistration from "./UnknownBarcodeRegistration";
import { useOutletContext } from "react-router-dom";
import BarcodeScanner from "../components/scanner/BarcodeScanner";
import { useEffect, useState, useRef } from "react";
import { BrowserQRCodeSvgWriter } from "@zxing/library";
import {
  Search,
  Package,
  ShoppingCart,
  ScanBarcode,
  Plus,
  Minus,
  Trash2,
  Banknote,
  Smartphone,
  CreditCard
} from "lucide-react";
import { apiRequest, ApiRequestError } from "../services/api";
import { useText } from "../i18n/language";
import "./Billing.css";
import "./LuxuryPOS.css";
import "./SignaturePOS.css";

interface Product {
  imageUrl?: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  sellingPrice: string | number;
  stock: string | number;
  unit: string;
}

interface ProductResponse {
  success: boolean;
  data: Product[];
}


interface PosConfig {
  storeName: string;
  checkoutEnabled: boolean;
  country: string;
  currency: string;
  taxEnabled: boolean;
  taxRate: number;
  paymentCash: boolean;
  paymentUPI: boolean;
  paymentCard: boolean;
  merchantUpiVpa?: string | null;
  splitPaymentEnabled?: boolean;
}

interface SaleResult {
  currency?: string | null;
  id: string;
  invoiceNumber: string;
  subtotal: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
}

interface ConfigResponse {
  success: boolean;
  data: PosConfig;
}

interface SaleResponse {
  success: boolean;
  data: SaleResult;
}

interface CartItem extends Product {
  quantity: number;
}

type SinglePaymentMethod = "CASH" | "UPI" | "CARD";
type PaymentMethod = SinglePaymentMethod | "SPLIT";
const splitMethods: SinglePaymentMethod[] = ["CASH", "UPI", "CARD"];

const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const roundQuantity = (value: number) =>
  Math.round(value * 1000) / 1000;



function quantityStep(unit: string) {
  return ["kg", "ltr"].includes(unit) ? 0.001 : 1;
}

export default function Billing() {
  const { userRole, storeId, userId } = useOutletContext<{
    userRole: string;
    storeId?: string;
    userId?: string;
  }>();

  const canRegisterProduct = userRole === "OWNER";

  const canRequestProduct =
    userRole === "CASHIER" || userRole === "MANAGER";

  const [requestBarcode, setRequestBarcode] =
    useState<string | null>(null);

  const [requestNotice, setRequestNotice] =
    useState<string | null>(null);

  const tr = useText();

  const [search, setSearch] = useState("");
  const [catalogCategory, setCatalogCategory] =
    useState("ALL");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [discount, setDiscount] = useState("0");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("CASH");
  const [splitAmounts, setSplitAmounts] = useState<Record<SinglePaymentMethod,string>>({CASH:"",UPI:"",CARD:""});
  const [cartError, setCartError] = useState("");

  const [config, setConfig] = useState<PosConfig | null>(null);
  const upiQrRef = useRef<HTMLDivElement>(null);

  const { currency, money } = useStoreCurrency();

  const [configError, setConfigError] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<SaleResult | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [checkoutBlocked, setCheckoutBlocked] = useState(false);
  const checkoutLock = useRef(false);

  const [offlineCaptureNotice, setOfflineCaptureNotice] =
    useState("");

  const [offlineCaptureBusy, setOfflineCaptureBusy] =
    useState(false);

  const [posOnline, setPosOnline] =
    useState(navigator.onLine);

  const checkoutRequestId = useRef<string | null>(null);
  const [pendingCheckout, setPendingCheckout] =
    useState<PendingCheckout | null>(null);

  const [journalReady, setJournalReady] =
    useState(false);

  const [journalError, setJournalError] =
    useState("");

  const [recovering, setRecovering] =
    useState(false);

  const [recoveryMessage, setRecoveryMessage] =
    useState("");

  useEffect(() => {
    function readJournal() {
      try {
        if (!storeId || !userId) {
          setJournalReady(false);
          return;
        }

        const pending = getPendingCheckout(storeId);

        setPendingCheckout(pending);
        setJournalReady(true);
        setJournalError("");

      } catch {
        setJournalReady(false);
        setJournalError(
          "Transaction journal unavailable. Checkout disabled."
        );
      }
    }

    readJournal();

    window.addEventListener("storage", readJournal);
    window.addEventListener("focus", readJournal);

    return () => {
      window.removeEventListener("storage", readJournal);
      window.removeEventListener("focus", readJournal);
    };
  }, [storeId, userId]);


  useEffect(() => {
    const update = () => setPosOnline(navigator.onLine);

    window.addEventListener("online", update);
    window.addEventListener("offline", update);

    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);


  const [showScanner, setShowScanner] = useState(false);
  const [scanLoading, setScanLoading] = useState(false);
  const scanLock = useRef(false);

  const [registrationNotice, setRegistrationNotice] =
    useState<{
      message: string;
      added: boolean;
    } | null>(null);

  const [registrationBarcode, setRegistrationBarcode] =
    useState<string | null>(null);

  const [unknownBarcode, setUnknownBarcode] =
    useState<string | null>(null);
  const billingActive = useRef(false);

  useEffect(() => {
    billingActive.current = true;

    return () => {
      billingActive.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    setConfig(null);
    setConfigError("");

    apiRequest<ConfigResponse>("/api/pos/config")
      .then(response => {
        if (!active) return;

        setConfig(response.data);

        if (response.data.paymentCash) {
          setPaymentMethod("CASH");
        } else if (response.data.paymentUPI) {
          setPaymentMethod("UPI");
        } else if (response.data.paymentCard) {
          setPaymentMethod("CARD");
        }
      })
      .catch(error => {
        if (active) {
          setConfigError(
            error instanceof Error
              ? error.message
              : "Unable to load billing settings."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [refresh]);


  useEffect(() => {
    let active = true;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");

      try {
        const session = getSharedSessionId();

        if (!storeId || !userId) {
          throw new Error("Account identity unavailable.");
        }

        if (!navigator.onLine) {
          const cached = await searchCachedProducts(
            storeId,
            userId,
            search
          );

          if (active && session === getSharedSessionId()) {
            setProducts(cached);
            setError(
              cached.length
                ? "Offline catalog. Prices and stock require online verification."
                : "No matching cached products. Reconnect to load products."
            );
          }

          return;
        }

        const response = await apiRequest<ProductResponse>(
          "/api/pos/products?search=" +
          encodeURIComponent(search.trim())
        );

        if (active && session === getSharedSessionId()) {
          setProducts(response.data);

          void cacheProducts(
            storeId,
            userId,
            response.data
          ).catch(() => {
            console.warn("Offline product cache unavailable.");
          });
        }
      } catch (err) {
        if (active) {
          setProducts([]);
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load products."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, refresh, posOnline, storeId, userId]);

    const categories = Array.from(
    new Map(
      products
        .filter(product => product.category)
        .map(product => [
          product.category!.id,
          product.category!.name
        ])
    ).entries()
  );

  const selectedCategory = categories.some(
    ([id]) => id === catalogCategory
  ) ? catalogCategory : "ALL";

  const visibleProducts = products.filter(
    product =>
      selectedCategory === "ALL" ||
      product.categoryId === selectedCategory
  );

  const subtotal = roundMoney(
    cart.reduce(
      (sum, item) =>
        sum + roundMoney(
          Number(item.sellingPrice) * item.quantity
        ),
      0
    )
  );

  const discountAmount = Number(discount || 0);

  const validDiscount =
    Number.isFinite(discountAmount) &&
    discountAmount >= 0 &&
    discountAmount <= subtotal;

  const total = roundMoney(
    subtotal - (validDiscount ? discountAmount : 0)
  );


  const taxRate = config?.taxEnabled ? config.taxRate : 0;
  const taxAmount = roundMoney(total * taxRate / 100);
  const finalTotal = roundMoney(total + taxAmount);

  useEffect(() => {
    const target = upiQrRef.current;
    if (!target) return;
    target.replaceChildren();
    if (paymentMethod !== "UPI" || !config?.merchantUpiVpa || !validDiscount || finalTotal <= 0) return;
    const params = new URLSearchParams({
      pa: config.merchantUpiVpa,
      pn: config.storeName,
      am: finalTotal.toFixed(2),
      cu: "INR",
      tn: "Shop invoice payment"
    });
    try {
      const svg = new BrowserQRCodeSvgWriter().write(`upi://pay?${params.toString()}`, 220, 220);
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", `UPI payment QR for INR ${finalTotal.toFixed(2)}`);
      target.append(svg);
    } catch {
      target.textContent = "Could not generate the UPI QR code.";
    }
  }, [paymentMethod, config?.merchantUpiVpa, finalTotal, validDiscount]);

  const singleAllowed = {
    CASH: !!config?.paymentCash,
    UPI: !!config?.paymentUPI,
    CARD: !!config?.paymentCard
  };
  const splitPayments = splitMethods.filter(method => splitAmounts[method].trim() !== "").map(method => ({
    method, amount: splitAmounts[method].trim()
  }));
  const splitValid = config?.splitPaymentEnabled === true && config.currency === "INR" &&
    splitPayments.length >= 2 && splitPayments.every(p => singleAllowed[p.method] &&
      /^\d{1,10}(\.\d{1,2})?$/.test(p.amount) && Number(p.amount) > 0) &&
    splitPayments.reduce((sum,p)=>sum+Math.round(Number(p.amount)*100),0) === Math.round(finalTotal*100);
  const paymentAllowed = paymentMethod === "SPLIT" ? splitValid : singleAllowed[paymentMethod];

  const canCheckout = journalReady && !pendingCheckout && !recovering && !!storeId && !!userId && !!navigator.locks && posOnline && requestBarcode === null &&
    registrationBarcode === null &&
    !scanLoading &&
    !showScanner &&
    cart.length > 0 &&
    validDiscount &&
    config !== null &&
    config.checkoutEnabled === true &&
    config.currency === currency &&
    paymentAllowed &&
    !saving &&
    !checkoutBlocked;

    // MB_OFFLINE_CAPTURE_V1

  const canCaptureOffline =
    offlineCashCaptureEnabled &&
    !posOnline &&
    !!storeId &&
    !!userId &&
    !!getOfflineAccessToken() &&
    !!navigator.locks &&
    ["OWNER", "MANAGER", "CASHIER"].includes(userRole) &&
    journalReady &&
    !pendingCheckout &&
    !recovering &&
    !saving &&
    !checkoutBlocked &&
    !offlineCaptureBusy &&
    !scanLoading &&
    !showScanner &&
    requestBarcode === null &&
    registrationBarcode === null &&
    cart.length > 0 &&
    validDiscount &&
    currency === "INR" &&
    config?.currency === "INR" &&
    config.checkoutEnabled &&
    config.paymentCash &&
    paymentMethod === "CASH";

  async function saveOfflineCashTransaction() {

    if (
      !canCaptureOffline ||
      !storeId ||
      !userId ||
      !config ||
      checkoutLock.current ||
      navigator.onLine
    ) return;

    const session = getSharedSessionId();

    const confirmed = window.confirm(
      "Development test only. Save a pending cash record? " +
      "This is not a confirmed sale or tax invoice. " +
      "Do not collect real customer payment."
    );

    if (!confirmed) return;

    checkoutLock.current = true;
    setOfflineCaptureBusy(true);
    setOfflineCaptureNotice("");

    try {

      const sale = await captureOfflineCash({
        storeId,
        userId,
        userRole,
        currency: config.currency,
        cashEnabled: config.paymentCash,
        items: cart.map(item => ({
          productId: item.id,
          name: item.name,
          quantity: item.quantity,
          unitPrice: Number(item.sellingPrice)
        })),
        discountAmount,
        taxRate,
        expectedTotal: finalTotal
      });

      if (
        !billingActive.current ||
        session !== getSharedSessionId()
      ) return;

      setCart([]);
      setDiscount("0");
      setReceipt(null);

      setOfflineCaptureNotice(
        "Test record saved locally. Reference: " +
        sale.requestId +
        ". Awaiting server verification."
      );

      window.dispatchEvent(
        new Event("mb-offline-cash-updated")
      );

    } catch (error) {

      if (
        billingActive.current &&
        session === getSharedSessionId()
      ) {
        setOfflineCaptureNotice(
          error instanceof Error
            ? error.message
            : "Unable to save offline transaction."
        );
      }

    } finally {

      checkoutLock.current = false;

      if (
        billingActive.current &&
        session === getSharedSessionId()
      ) {
        setOfflineCaptureBusy(false);
      }
    }
  }

  async function recoverPendingSale() {
    if (
      !storeId ||
      !userId ||
      recovering ||
      checkoutLock.current ||
      !navigator.onLine
    ) return;

    if (userRole !== "OWNER" && userRole !== "MANAGER") {
      setRecoveryMessage(
        "Ask the store owner or manager to verify this sale."
      );
      return;
    }

    const session = getSharedSessionId();

    checkoutLock.current = true;
    setRecovering(true);
    setRecoveryMessage("");

    try {
      const pending = getPendingCheckout(storeId);

      if (!pending) {
        setPendingCheckout(null);
        setRecoveryMessage(
          "No pending transaction on this browser."
        );
        return;
      }

      const response = await apiRequest<{
        success: boolean;
        data: {
          state: "CONFIRMED" | "NOT_FOUND" | "REVIEW_REQUIRED";
          sale: SaleResult | null;
        };
      }>(
        "/api/pos/sales/recovery/" +
        encodeURIComponent(pending.requestId),
        { cache: "no-store" }
      );

      if (
        session !== getSharedSessionId() ||
        !billingActive.current
      ) {
        throw new Error("Account session changed.");
      }

      if (
        response.success &&
        response.data.state === "CONFIRMED" &&
        response.data.sale?.invoiceNumber
      ) {
        await acknowledgeConfirmedSale(
          storeId,
          pending.userId,
          pending.requestId
        );

        setPendingCheckout(null);
        checkoutRequestId.current = null;
        setCheckoutBlocked(false);
        setCart([]);
        setDiscount("0");
        setCartError("");
        setReceipt(response.data.sale);
        setMobileCartOpen(true);
        setRefresh(previous => previous + 1);

        setRecoveryMessage(
          "Existing invoice recovered. No new sale created."
        );

      } else {
        setRecoveryMessage(
          "Sale is not confirmed. Do not collect payment again. " +
          "Verify sales records and external payment status."
        );
      }

    } catch (error) {
      setRecoveryMessage(
        error instanceof Error
          ? error.message
          : "Unable to verify transaction."
      );

    } finally {
      checkoutLock.current = false;
      setRecovering(false);
    }
  }

  async function completeSale() {
    if (requestBarcode !== null) return;
    if (
      !canCheckout ||
      checkoutLock.current ||
      scanLock.current ||
      registrationBarcode !== null
    ) return;

    const confirmed = window.confirm(
      "Confirm payment received by " +
      paymentMethod +
      ". Estimated total: " +
      money(finalTotal) +
      ". Final amount is calculated by the server."
    );

    if (!confirmed || !navigator.onLine) return;

    if (!storeId || !userId) return;

    const requestId = crypto.randomUUID();
    const checkoutSession = getSharedSessionId();

    checkoutRequestId.current = requestId;

    checkoutLock.current = true;
    setSaving(true);
    setCartError("");
    setReceipt(null);

    try {
      const pending = await beginCheckout(
        storeId,
        userId,
        requestId
      );

      setPendingCheckout(pending);

      if (
        checkoutSession !== getSharedSessionId() ||
        !billingActive.current ||
        !navigator.onLine
      ) {
        throw new Error(
          "Checkout session changed. Verification required."
        );
      }

      const response = await apiRequest<SaleResponse>(
        "/api/pos/sales",
        {
          method: "POST",
          body: JSON.stringify({
            requestId,
            items: cart.map(item => ({
              productId: item.id,
              quantity: item.quantity
            })),
            discountAmount: roundMoney(discountAmount),
            paymentMethod,
            ...(paymentMethod === "SPLIT" ? { payments:splitPayments } : {})
          })
        }
      );

      if (!response.success || !response.data?.invoiceNumber) {
        throw new Error("Sale confirmation was not received.");
      }

      if (
        checkoutSession !== getSharedSessionId() ||
        !billingActive.current
      ) {
        throw new Error("Checkout session changed.");
      }

      await acknowledgeConfirmedSale(
        storeId,
        userId,
        requestId
      );

      setPendingCheckout(null);
      checkoutRequestId.current = null;
      setReceipt(response.data);
      setSplitAmounts({CASH:"",UPI:"",CARD:""});
      setCart([]);
      setDiscount("0");
      setRefresh(previous => previous + 1);
    } catch (error) {
      setCheckoutBlocked(true);

      setCartError(
        (error instanceof Error
          ? error.message
          : "Unable to confirm sale.") +
        " Verify whether the sale was saved before retrying."
      );
    } finally {
      checkoutLock.current = false;
      setSaving(false);
    }
  }

  async function handleBarcodeScan(
    rawBarcode: string,
    newlyRegistered = false
  ) {
    if (requestBarcode !== null) return;
    if (
      scanLock.current ||
      checkoutLock.current ||
      checkoutBlocked
    ) return;

    const barcode = rawBarcode.trim();
    setUnknownBarcode(null);
    setCartError("");

    if (!barcode || barcode.length > 100) {
      setCartError("Invalid barcode.");
      return;
    }

    scanLock.current = true;
    setScanLoading(true);

    const session = getSharedSessionId();

    try {
      // OFFLINE_BARCODE_LOOKUP_V1

      if (!storeId || !userId) {
        throw new Error("Account identity unavailable.");
      }

      if (!navigator.onLine) {
        if (newlyRegistered) {
          throw new Error(
            "Reconnect to verify the registered product."
          );
        }

        const cached = await searchCachedProducts(
          storeId,
          userId,
          barcode
        );

        if (
          !billingActive.current ||
          session !== getSharedSessionId() ||
          checkoutLock.current
        ) return;

        const matches = cached.filter(
          product => product.barcode === barcode
        );

        if (matches.length !== 1) {
          setCartError(
            matches.length > 1
              ? "Duplicate cached barcode. Reconnect to verify."
              : "Barcode unavailable offline. Reconnect to identify the product."
          );
          return;
        }

        const product = matches[0]!;

        if (addProduct(product)) {
          setCartError(
            "Offline product added. Price and stock require online verification."
          );
        }

        return;
      }

      const response = await apiRequest<{
        success: boolean;
        data: Product;
      }>(
        "/api/pos/barcode?barcode=" +
        encodeURIComponent(barcode)
      );

      if (
        !billingActive.current ||
        session !== getSharedSessionId()
      ) return;

      if (
        !response.success ||
        !response.data ||
        response.data.barcode !== barcode
      ) {
        throw new Error("Barcode could not be identified.");
      }

      if (checkoutLock.current) return;

      void cacheProducts(
        storeId,
        userId,
        [response.data]
      ).catch(() => {
        console.warn("Barcode cache unavailable.");
      });

      const added = addProduct(response.data);

      if (newlyRegistered) {
        setRegistrationNotice({
          added,
          message: added
            ? response.data.name +
              " registered successfully and added to the bill."
            : response.data.name +
              " registered successfully but could not be added to the bill."
        });
      }
    } catch (err) {
      if (billingActive.current && session === getSharedSessionId()) {
        if (newlyRegistered) {
          setRegistrationNotice({
            added: false,
            message:
              "Product saved, but automatic lookup failed. Search for the product manually."
          });

          setCartError(
            err instanceof Error
              ? err.message
              : "Unable to retrieve registered product."
          );

          return;
        }

        if (
          err instanceof ApiRequestError &&
          err.status === 404 &&
          err.message === "Barcode not registered in this store."
        ) {
          setUnknownBarcode(barcode);
          setShowScanner(false);
          setCartError("");
          return;
        }

        setCartError(
          err instanceof Error
            ? err.message
            : "Unable to identify barcode."
        );
      }
    } finally {
      scanLock.current = false;

      if (billingActive.current && session === getSharedSessionId()) {
        setScanLoading(false);
      }
    }
  }

  function addProduct(product: Product): boolean {
    if (requestBarcode !== null) return false;
    if (
      (registrationBarcode !== null || showScanner) &&
      !scanLock.current
    ) return false;
    if (checkoutLock.current || checkoutBlocked) return false;
    setCartError("");

    const existing = cart.find(
      item => item.id === product.id
    );

    const stock = Number(product.stock);
    const step = quantityStep(product.unit);

    const increment = step < 1
      ? Math.min(1, stock)
      : 1;

    const nextQuantity = roundQuantity(
      (existing?.quantity || 0) + increment
    );

    if (nextQuantity <= 0 || nextQuantity > stock) {
      setCartError(
        "Insufficient stock for " + product.name
      );
      return false;
    }

    if (!existing && cart.length >= 100) {
      setCartError("Maximum 100 products per bill.");
      return false;
    }

    setCart(previous =>
      existing
        ? previous.map(item =>
            item.id === product.id
              ? { ...product, quantity: nextQuantity }
              : item
          )
        : [
            ...previous,
            { ...product, quantity: nextQuantity }
          ]
    );
    return true;
  }

function updateQuantity(id: string, quantity: number) {
    if (requestBarcode !== null) return;
    if (
      checkoutLock.current ||
      checkoutBlocked ||
      scanLock.current ||
      showScanner ||
      registrationBarcode !== null
    ) return;
    setCartError("");

    const item = cart.find(product => product.id === id);

    if (!item || !Number.isFinite(quantity)) return;

    const next = roundQuantity(quantity);

    if (next <= 0) {
      setCartError("Quantity must be greater than zero.");
      return;
    }

    if (
      quantityStep(item.unit) === 1 &&
      !Number.isInteger(next)
    ) {
      setCartError("Enter a whole-number quantity.");
      return;
    }

    if (next > Number(item.stock)) {
      setCartError("Quantity exceeds available stock.");
      return;
    }

    setCart(previous =>
      previous.map(product =>
        product.id === id
          ? { ...product, quantity: next }
          : product
      )
    );
  }

  function removeProduct(id: string) {
    if (requestBarcode !== null) return;
    if (
      checkoutLock.current ||
      checkoutBlocked ||
      scanLock.current ||
      showScanner ||
      registrationBarcode !== null
    ) return;
    setCart(previous =>
      previous.filter(item => item.id !== id)
    );
    setCartError("");
  }

  async function restoreOfflineCart(
    items: { productId: string; quantity: number }[]
  ) {
    if (
      checkoutLock.current ||
      checkoutBlocked ||
      scanLock.current ||
      !navigator.onLine ||
      cart.length > 0
    ) {
      throw new Error("Cart cannot be restored right now.");
    }

    const session = getSharedSessionId();

    const response = await apiRequest<ProductResponse>(
      "/api/pos/products/by-ids",
      {
        method: "POST",
        body: JSON.stringify({
          ids: items.map(item => item.productId)
        })
      }
    );

    if (
      session !== getSharedSessionId() ||
      !billingActive.current
    ) {
      throw new Error("Billing session changed.");
    }

    if (!response.success || !Array.isArray(response.data)) {
      throw new Error("Unable to verify current products.");
    }

    const restored: CartItem[] = [];

    if (!items.length || items.length > 100) {
      throw new Error("Invalid draft item count.");
    }

    const seen = new Set<string>();

    for (const item of items) {
      const product = response.data.find(
        row => row.id === item.productId
      );

      if (!product) {
        throw new Error(
          "A saved product is unavailable in the current catalog."
        );
      }

      if (
        seen.has(item.productId) ||
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0 ||
        item.quantity > Number(product.stock) ||
        roundQuantity(item.quantity) !== item.quantity ||
        (
          quantityStep(product.unit) === 1 &&
          !Number.isInteger(item.quantity)
        )
      ) {
        throw new Error(
          "Review saved quantity for " + product.name
        );
      }

      seen.add(item.productId);

      restored.push({
        ...product,
        quantity: item.quantity
      });
    }

    if (
      checkoutLock.current ||
      scanLock.current ||
      session !== getSharedSessionId() ||
      !billingActive.current
    ) {
      throw new Error("Billing state changed.");
    }

    setCart(previous =>
      previous.length ? previous : restored
    );

    setDiscount("0");
    setReceipt(null);
    setCartError("");
  }

  function clearCart() {
    if (requestBarcode !== null) return;
    if (
      checkoutLock.current ||
      checkoutBlocked ||
      scanLock.current ||
      showScanner ||
      registrationBarcode !== null
    ) return;
    if (!window.confirm("Clear the current bill?")) return;

    setCart([]);
    setDiscount("0");
    setCartError("");
  }

  return (
    <section
  className="sd-pos"
  onClickCapture={(event) => {
    if (requestBarcode === null) return;

    const target = event.target;

    if (
      target instanceof Element &&
      target.closest(".sd-request-overlay")
    ) return;

    event.preventDefault();
    event.stopPropagation();
  }}
  onKeyDownCapture={(event) => {
    if (requestBarcode === null) return;

    const target = event.target;

    if (
      target instanceof Element &&
      target.closest(".sd-request-overlay")
    ) return;

    event.preventDefault();
    event.stopPropagation();
  }}
>

  {canRequestProduct &&
        requestBarcode === null &&
        registrationBarcode === null &&
        !showScanner && (
          <div className="sd-pos-request-navigation">
            <RequestHistoryLink
              to="/my-product-requests"
              className="sd-pos-request-history"
              onClick={event => {
                if (
                  saving ||
                  scanLock.current ||
                  checkoutLock.current ||
                  checkoutBlocked
                ) {
                  event.preventDefault();
                  return;
                }

                if (
                  cart.length > 0 &&
                  !window.confirm(
                    "Leaving Billing may clear your cart. Continue?"
                  )
                ) {
                  event.preventDefault();
                }
              }}
            >
              My Product Requests
            </RequestHistoryLink>
          </div>
        )}

{canRequestProduct && requestBarcode !== null && (
    <ProductRequestForm
      key={requestBarcode}
      barcode={requestBarcode}
      onClose={() => setRequestBarcode(null)}
      onSubmitted={(barcode) => {
        if (!billingActive.current) return;

        setRequestBarcode(null);
        setUnknownBarcode(null);
        setRequestNotice(
          "Request submitted for barcode " +
          barcode +
          ". Waiting for owner approval."
        );
      }}
    />
  )}

  {requestNotice && (
    <div className="sd-pos-request-notice" role="status">
      <div>
        <strong>Product Request Submitted</strong>
        <p>{requestNotice}</p>
      </div>

      <button
        type="button"
        onClick={() => setRequestNotice(null)}
      >
        Dismiss
      </button>
    </div>
  )}


      {registrationNotice && (
        <div
          className={
            "sd-registration-notice " +
            (registrationNotice.added
              ? "success"
              : "warning")
          }
          role="status"
        >
          <div>
            <strong>
              {registrationNotice.added
                ? "Product Registered"
                : "Registration Update"}
            </strong>

            <p>{registrationNotice.message}</p>
          </div>

          <button
            type="button"
            aria-label="Dismiss registration message"
            onClick={() => setRegistrationNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {canRegisterProduct && registrationBarcode !== null && (
        <UnknownBarcodeRegistration
          key={registrationBarcode}
          barcode={registrationBarcode}
          onClose={() => {
            setRegistrationBarcode(null);
          }}
          onRegistered={(barcode) => {
            setRegistrationBarcode(null);
            setUnknownBarcode(null);
            setRegistrationNotice({
              added: false,
              message: "Product saved. Checking cart addition..."
            });

            void handleBarcodeScan(barcode, true);
          }}
        />
      )}

      {unknownBarcode !== null && (
        <div className="sd-unknown-barcode" role="alert">
          <h3>Product Not Available</h3>

          <p>Scanned barcode:</p>
          <strong>{unknownBarcode}</strong>

          <p>
            No active product matches this barcode.
            {canRegisterProduct
              ? "You can register this product after checking its details."
              : "Ask the store owner to check or register it."}
          </p>

          <div className="sd-unknown-barcode-actions">

  {canRequestProduct && unknownBarcode && (
    <button
      type="button"
      className="sd-pos-request-btn"
      disabled={
        scanLoading ||
        saving ||
        checkoutBlocked ||
        requestBarcode !== null ||
        registrationBarcode !== null
      }
      onClick={() => {
        if (
          scanLock.current ||
          checkoutLock.current ||
          checkoutBlocked
        ) return;

        setRequestNotice(null);
        setRequestBarcode(unknownBarcode);
      }}
    >
      Request Product Registration
    </button>
  )}


            {canRegisterProduct && (
              <button
                type="button"
                disabled={
                  scanLoading ||
                  saving ||
                  checkoutBlocked ||
                  registrationBarcode !== null
                }
                onClick={() => {
                  if (
                    scanLock.current ||
                    checkoutLock.current ||
                    !canRegisterProduct
                  ) return;

                  setRegistrationBarcode(unknownBarcode);
                }}
              >
                Register New Product
              </button>
            )}
            <button
              type="button"
              disabled={
                scanLoading ||
                saving ||
                checkoutBlocked ||
                registrationBarcode !== null
              }
              onClick={() => {
                setUnknownBarcode(null);
                setShowScanner(true);
              }}
            >
              Scan Again
            </button>

            <button
              type="button"
              onClick={() => setUnknownBarcode(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {showScanner && (
        <BarcodeScanner
          continuous={true}
          onScan={handleBarcodeScan}
          onClose={() => {
            if (!scanLock.current) {
              setShowScanner(false);
            }
          }}
        />
      )}

      {scanLoading && (
        <div className="sd-pos-scan-loading" role="status">
          Identifying product and retrieving saved price...
        </div>
      )}
      <div className="sd-pos-heading">
        <h2>
          {tr(
            "Point of Sale",
            "\u0C2C\u0C3F\u0C32\u0C4D\u0C32\u0C3F\u0C02\u0C17\u0C4D",
            "\u092C\u093F\u0932\u093F\u0902\u0917"
          )}
        </h2>
        <p>Search products and prepare customer bills.</p>
      </div>

      <div className="sd-pos-layout">
        <section className="sd-pos-panel">
          <div className="sd-pos-search">
            <Search size={20} />
            <input
              value={search}
              maxLength={100}
              onChange={event =>
                setSearch(event.target.value)
              }
              placeholder="Search product, SKU or barcode..."
              aria-label="Search products"
            />
            <button
              type="button"
              className="sd-pos-scan-button"
              title="Scan product barcode"
              aria-label="Scan product barcode"
              disabled={
                saving ||
                checkoutBlocked ||
                scanLoading ||
                showScanner
              }
              onClick={() => setShowScanner(true)}
            >
              <ScanBarcode size={22} />
              <span>Scan</span>
            </button>
          </div>

                    <div className="sd-catalog-heading">
            <h3>Product Catalog</h3>
            <span>{visibleProducts.length} products</span>
          </div>

          <div className="sd-catalog-categories">
            <button
              type="button"
              aria-pressed={selectedCategory === "ALL"}
              className={selectedCategory === "ALL" ? "active" : ""}
              onClick={() => setCatalogCategory("ALL")}
            >
              All Products
            </button>

            {categories.map(([id, name]) => (
              <button
                type="button"
                key={id}
                aria-pressed={selectedCategory === id}
                className={selectedCategory === id ? "active" : ""}
                onClick={() => setCatalogCategory(id)}
              >
                {name}
              </button>
            ))}
          </div>

          {loading ? (
            <p>Loading products...</p>
          ) : error ? (
            <p role="alert" className="sd-pos-error">
              {error}
            </p>
          ) : products.length === 0 ? (
            <div className="sd-pos-empty">
              <Package size={42} />
              <h3>No products found</h3>
              <p>Add products or try another search.</p>
            </div>
          ) : (
            <div className="sd-pos-products">
              {visibleProducts.map(product => (
                <article
                  className="sd-pos-product"
                  key={product.id}
                >
                  <ProductImage
  imageUrl={product.imageUrl ?? null}
  name={product.name}
  className="sd-catalog-product-photo"
/>

                  <h4>{product.name}</h4>
                  <p>{product.barcode || product.sku || "-"}</p>

                  <strong>
                    {money(Number(product.sellingPrice))}
                  </strong>

                  <small>
                    Stock: {product.stock} {product.unit}
                  </small>

                  <button
                    className="sd-pos-add"
                    disabled={
                      Number(product.stock) <
                      quantityStep(product.unit)
                    }
                    onClick={() => {
                      if (!scanLock.current) {
                        addProduct(product);
                      }
                    }}
                  >
                    <Plus size={16} />
                    {Number(product.stock) <
                    quantityStep(product.unit)
                      ? "Out of stock"
                      : "Add to Bill"}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section
          id="sd-current-bill"
          className={`sd-pos-panel sd-mobile-cart-panel ${
             mobileCartOpen ? "sd-mobile-cart-open" : ""
          }`}
        >
         <button
           type="button"
            className="sd-mobile-cart-close"
            onClick={() => setMobileCartOpen(false)}
            disabled={saving}
          >
            <span>Continue Shopping</span>
            <span aria-hidden="true">&#10005;</span>
          </button>
          <div className="sd-pos-cart-title">

            <ShoppingCart size={22} />
            <h3>Current Bill ({cart.length})</h3>

            {cart.length > 0 && (
              <button
                className="sd-pos-clear"
                onClick={clearCart}
              >
                Clear
              </button>
            )}
          </div>

          {cartError && (
            <p role="alert" className="sd-pos-error">
              {cartError}
            </p>
          )}

          {cart.length === 0 ? (
            <div className="sd-pos-empty">
              <ShoppingCart size={42} />
              <h3>Cart is empty</h3>
              <p>Add products to prepare a bill.</p>
            </div>
          ) : (
            <div className="sd-pos-cart-items">
              {cart.map(item => {
                const step =
                  quantityStep(item.unit) < 1 ? 0.1 : 1;

                return (
                  <article
                    className="sd-pos-cart-item"
                    key={item.id}
                  >
                    <div className="sd-pos-cart-item-top">
          <ProductImage
            imageUrl={item.imageUrl ?? null}
            name={item.name}
            className="sd-cart-product-photo"
          />
                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {money(Number(item.sellingPrice))}
                          {" / "}{item.unit}
                        </small>
                      </div>

                      <button
                        className="sd-pos-remove"
                        aria-label={"Remove " + item.name}
                        onClick={() => removeProduct(item.id)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>

                    <div className="sd-pos-cart-item-bottom">
                      <div className="sd-pos-quantity">
                        <button
                          aria-label="Decrease quantity"
                          disabled={item.quantity <= step}
                          onClick={() =>
                            updateQuantity(
                              item.id,
                              item.quantity - step
                            )
                          }
                        >
                          <Minus size={15} />
                        </button>

                        <input
                          key={item.quantity}
                          type="number"
                          aria-label={
                            "Quantity for " + item.name
                          }
                          min={quantityStep(item.unit)}
                          max={Number(item.stock)}
                          step={quantityStep(item.unit)}
                          defaultValue={item.quantity}
                          onBlur={event => {
                            const value = Number(
                              event.target.value
                            );

                            event.target.value =
                              String(item.quantity);

                            updateQuantity(item.id, value);
                          }}
                          onKeyDown={event => {
                            if (event.key === "Enter") {
                              event.currentTarget.blur();
                            }
                          }}
                        />

                        <button
                          aria-label="Increase quantity"
                          disabled={
                            roundQuantity(
                              item.quantity + step
                            ) > Number(item.stock)
                          }
                          onClick={() =>
                            updateQuantity(
                              item.id,
                              item.quantity + step
                            )
                          }
                        >
                          <Plus size={15} />
                        </button>
                      </div>

                      <strong>
                        {money(
                          roundMoney(
                            Number(item.sellingPrice) *
                            item.quantity
                          )
                        )}
                      </strong>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {storeId && userId && (
            <>
<OfflineDraftPanel
              key={storeId + ":" + userId}
              storeId={storeId}
              userId={userId}
              items={cart.map(item => ({
                productId: item.id,
                quantity: item.quantity
              }))}
              disabled={
                saving ||
                checkoutBlocked ||
                scanLoading ||
                showScanner ||
                registrationBarcode !== null ||
                requestBarcode !== null
              }
              onRestore={restoreOfflineCart}
            />

{storeId && userId && (
  <OfflineCashPanel
    key={JSON.stringify([storeId, userId])}
    storeId={storeId}
    userId={userId}
    disabled={
      saving ||
      recovering ||
      checkoutBlocked ||
      !journalReady ||
      !!pendingCheckout
    }
    money={money}
  />
)}
</>
          )}
          {(pendingCheckout || journalError || recoveryMessage) && (
            <div className="sd-offline-panel" role="status">
              <strong>
                Transaction Verification
              </strong>

              {journalError && (
                <p>{journalError}</p>
              )}

              {pendingCheckout && (
                <>
                  <p>
                    Previous checkout requires verification.
                    Do not collect payment again.
                  </p>

                  <small>
                    Reference: {pendingCheckout.requestId}
                  </small>

                  <small>
                    {new Date(
                      pendingCheckout.createdAt
                    ).toLocaleString()}
                  </small>

                  {userRole === "OWNER" ||
                   userRole === "MANAGER" ? (
                    <div className="sd-offline-actions">
                      <button
                        type="button"
                        disabled={
                          recovering || saving || !posOnline
                        }
                        onClick={() => void recoverPendingSale()}
                      >
                        {recovering
                          ? "Verifying..."
                          : "Verify Transaction"}
                      </button>
                    </div>
                  ) : (
                    <p>
                      Contact the store owner or manager.
                    </p>
                  )}
                </>
              )}

              {recoveryMessage && (
                <p>{recoveryMessage}</p>
              )}
            </div>
          )}
          <div className="sd-pos-summary">
            <div className="sd-pos-summary-row">
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>

            <label className="sd-pos-summary-row">
              <span>Discount ({currency ?? "--"})</span>
              <input
                type="number"
                min="0"
                max={subtotal}
                step="0.01"
                value={discount}
                disabled={cart.length === 0 || saving || checkoutBlocked}
                onChange={event =>
                  setDiscount(event.target.value)
                }
              />
            </label>

            {!validDiscount && (
              <p className="sd-pos-error" role="alert">
                Discount must be between zero and subtotal.
              </p>
            )}
          </div>


          <div className="sd-pos-summary-row">
            <span>Tax ({taxRate}%)</span>
            <strong>
              {config ? money(taxAmount) : "--"}
            </strong>
          </div>

          {configError && (
            <p role="alert" className="sd-pos-error">
              {configError}
            </p>
          )}

          {!config && !configError && (
            <p>Loading billing settings...</p>
          )}

          {config && !config.checkoutEnabled && (
            <p role="alert" className="sd-pos-error">
              Checkout is not enabled for {config.currency} yet.
            </p>
          )}

          {config &&
            !config.paymentCash &&
            !config.paymentUPI &&
            !config.paymentCard && (
              <p role="alert" className="sd-pos-error">
                No payment methods are enabled.
              </p>
          )}

          {config && config.currency !== currency && (
            <p role="alert" className="sd-pos-error">
              Store currency mismatch. Refresh before checkout.
            </p>
          )}

          <div className="sd-pos-total">
            <span>Estimated payable</span>
            <strong>
              {validDiscount && config ? money(finalTotal) : "--"}
            </strong>
          </div>

          <h4>Payment Method</h4>

          <div className="sd-pos-payments">
            <button
              className={paymentMethod === "CASH" ? "active" : ""}
              disabled={!config?.paymentCash || saving || checkoutBlocked} aria-pressed={paymentMethod === "CASH"}
              onClick={() => setPaymentMethod("CASH")}
            >
              <Banknote size={20} />
              Cash
            </button>

            <button
              className={paymentMethod === "UPI" ? "active" : ""}
              disabled={!config?.paymentUPI || saving || checkoutBlocked} aria-pressed={paymentMethod === "UPI"}
              onClick={() => setPaymentMethod("UPI")}
            >
              <Smartphone size={20} />
              UPI
            </button>

            <button
              className={paymentMethod === "CARD" ? "active" : ""}
              disabled={!config?.paymentCard || saving || checkoutBlocked} aria-pressed={paymentMethod === "CARD"}
              onClick={() => setPaymentMethod("CARD")}
            >
              <CreditCard size={20} />
              Card
            </button>
            {config?.splitPaymentEnabled && (
              <button type="button" className={paymentMethod === "SPLIT" ? "active" : ""}
                disabled={saving || checkoutBlocked || splitMethods.filter(m=>singleAllowed[m]).length<2}
                aria-pressed={paymentMethod === "SPLIT"} onClick={()=>setPaymentMethod("SPLIT")}>
                Split (test)
              </button>
            )}
          </div>
          {paymentMethod === "UPI" && config?.merchantUpiVpa && (
            <section className="sd-offline-panel" aria-label="Merchant UPI payment">
              <strong>Pay directly to shop merchant</strong>
              <p>Amount: {money(finalTotal)} · UPI ID: {config.merchantUpiVpa}</p>
              <div ref={upiQrRef} />
              <p>After checking the merchant account for this exact amount, record the sale. QR scans and screenshots are not verified payments; this confirmation is manual.</p>
            </section>
          )}
          {(paymentMethod === "CASH" || paymentMethod === "CARD" || (paymentMethod === "UPI" && !config?.merchantUpiVpa)) && (
            <p className="sd-offline-panel">{paymentMethod} payment confirmation is recorded manually by the cashier. This app does not verify cash receipt or external card-terminal/UPI payment.</p>
          )}
          {paymentMethod === "SPLIT" && config?.splitPaymentEnabled && (
            <div className="sd-offline-panel">
              <strong>Split payment â€” test only</strong>
              {splitMethods.filter(m=>singleAllowed[m]).map(method=>(
                <label key={method} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginTop:8}}>
                  {method}
                  <input aria-label={method+" split amount"} inputMode="decimal" value={splitAmounts[method]}
                    disabled={saving || checkoutBlocked} placeholder="0.00" onChange={event=>setSplitAmounts(prev=>({...prev,[method]:event.target.value}))}/>
                </label>
              ))}
              <p>Enter at least two recorded amounts. Total must equal {money(finalTotal)}. No automatic money transfer.</p>
              {!splitValid && <p>Split totals must match before checkout.</p>}
            </div>
          )}


          <button
            className="sd-pos-checkout"
            disabled={!canCheckout}
            onClick={completeSale}
          >
            {saving ? "Processing Sale..." : "Complete Sale"}
          </button>


          {!posOnline && (
            <div className="sd-offline-panel">

              <strong>Offline Billing</strong>

              <p>
                Internet connection unavailable.
                Cached prices and stock require verification.
              </p>

              {offlineCashCaptureEnabled ? (
                <>
                  <p>
                    Development testing only.
                    Do not collect real customer payments.
                  </p>

                  <button
                    type="button"
                    className="sd-pos-checkout"
                    disabled={!canCaptureOffline}
                    onClick={() =>
                      void saveOfflineCashTransaction()
                    }
                  >
                    {offlineCaptureBusy
                      ? "Saving pending record..."
                      : "Save Test Cash Transaction"}
                  </button>
                </>
              ) : (
                <p>
                  Cash collection is disabled offline.
                  Save your cart as a draft.
                </p>
              )}

            </div>
          )}

          {offlineCaptureNotice && (
            <div className="sd-offline-panel" role="status">
              <p>{offlineCaptureNotice}</p>
            </div>
          )}

          <p className="sd-pos-checkout-note">
            Confirm payment externally before completing the sale.
            The server calculates final prices, tax and stock.
          </p>

          {checkoutBlocked && (
            <p role="alert" className="sd-pos-error">
              Checkout locked. Verify sales records before
              refreshing this page or creating another bill.
            </p>
          )}

          {receipt && (
            <div className="sd-pos-receipt" role="status">
              <h3>Sale Completed Successfully</h3>
              <p>Invoice: {receipt.invoiceNumber}</p>
              <ReceiptActions receipt={receipt} />

              <div className="sd-pos-summary-row">
                <span>Subtotal</span>
                <strong>{money(Number(receipt.subtotal))}</strong>
              </div>

              <div className="sd-pos-summary-row">
                <span>Discount</span>
                <strong>{money(Number(receipt.discountAmount))}</strong>
              </div>

              <div className="sd-pos-summary-row">
                <span>Tax</span>
                <strong>{money(Number(receipt.taxAmount))}</strong>
              </div>

              <div className="sd-pos-summary-row">
                <span>Recorded payment</span>
                <strong>{money(Number(receipt.totalAmount))}</strong>
              </div>

              <button
                className="sd-pos-add"
                onClick={() => setReceipt(null)}
              >
                Dismiss Receipt
              </button>
            </div>
          )}

                </section>
      </div>

      {!mobileCartOpen &&
        !showScanner &&
        registrationBarcode === null &&
        requestBarcode === null &&
        (cart.length > 0 || receipt || checkoutBlocked) && (
          <button
            type="button"
            className="sd-mobile-cart-bar"
            aria-controls="sd-current-bill"
            aria-expanded={mobileCartOpen}
            onClick={() => setMobileCartOpen(true)}
          >
            <ShoppingCart size={25} />

            <span className="sd-mobile-cart-info">
              <small>
                {receipt
                  ? "Sale completed"
                  : `${cart.length} products`}
              </small>

              <strong>
                {receipt
                  ? money(Number(receipt.totalAmount))
                  : config && validDiscount
                    ? money(finalTotal)
                    : "--"}
              </strong>
            </span>

            <span>
              {receipt ? "View Receipt" : "View Bill"} &#8593;
            </span>
          </button>
        )}
    </section>
  );
}
