import { useEffect, useState, useRef } from "react";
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
import { apiRequest } from "../services/api";
import { useText } from "../i18n/language";
import "./Billing.css";

interface Product {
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
  currency: string;
  taxEnabled: boolean;
  taxRate: number;
  paymentCash: boolean;
  paymentUPI: boolean;
  paymentCard: boolean;
}

interface SaleResult {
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

type PaymentMethod = "CASH" | "UPI" | "CARD";

const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const roundQuantity = (value: number) =>
  Math.round(value * 1000) / 1000;

const money = (value: number) =>
  value.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR"
  });

function quantityStep(unit: string) {
  return ["kg", "ltr"].includes(unit) ? 0.001 : 1;
}

export default function Billing() {
  const tr = useText();

  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState("0");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("CASH");
  const [cartError, setCartError] = useState("");

  const [config, setConfig] = useState<PosConfig | null>(null);
  const [configError, setConfigError] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<SaleResult | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [checkoutBlocked, setCheckoutBlocked] = useState(false);
  const checkoutLock = useRef(false);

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
        const response = await apiRequest<ProductResponse>(
          "/api/pos/products?search=" +
          encodeURIComponent(search.trim())
        );

        if (active) setProducts(response.data);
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
  }, [search, refresh]);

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

  const paymentAllowed = config
    ? {
        CASH: config.paymentCash,
        UPI: config.paymentUPI,
        CARD: config.paymentCard
      }[paymentMethod]
    : false;

  const canCheckout =
    cart.length > 0 &&
    validDiscount &&
    config !== null &&
    config.currency === "INR" &&
    paymentAllowed &&
    !saving &&
    !checkoutBlocked;

  async function completeSale() {
    if (!canCheckout || checkoutLock.current) return;

    const confirmed = window.confirm(
      "Confirm payment received by " +
      paymentMethod +
      ". Estimated total: " +
      money(finalTotal) +
      ". Final amount is calculated by the server."
    );

    if (!confirmed) return;

    checkoutLock.current = true;
    setSaving(true);
    setCartError("");
    setReceipt(null);

    try {
      const response = await apiRequest<SaleResponse>(
        "/api/pos/sales",
        {
          method: "POST",
          body: JSON.stringify({
            items: cart.map(item => ({
              productId: item.id,
              quantity: item.quantity
            })),
            discountAmount: roundMoney(discountAmount),
            paymentMethod
          })
        }
      );

      if (!response.success || !response.data?.invoiceNumber) {
        throw new Error("Sale confirmation was not received.");
      }

      setReceipt(response.data);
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

  function addProduct(product: Product) {
    if (checkoutLock.current || checkoutBlocked) return;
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
      return;
    }

    if (!existing && cart.length >= 100) {
      setCartError("Maximum 100 products per bill.");
      return;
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
  }

  function updateQuantity(id: string, quantity: number) {
    if (checkoutLock.current || checkoutBlocked) return;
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
    if (checkoutLock.current || checkoutBlocked) return;
    setCart(previous =>
      previous.filter(item => item.id !== id)
    );
    setCartError("");
  }

  function clearCart() {
    if (checkoutLock.current || checkoutBlocked) return;
    if (!window.confirm("Clear the current bill?")) return;

    setCart([]);
    setDiscount("0");
    setCartError("");
  }

  return (
    <section className="sd-pos">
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
            <ScanBarcode size={22} />
          </div>

          <h3>Products</h3>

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
              {products.map(product => (
                <article
                  className="sd-pos-product"
                  key={product.id}
                >
                  <div className="sd-pos-product-icon">
                    <Package size={25} />
                  </div>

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
                    onClick={() => addProduct(product)}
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

        <section className="sd-pos-panel">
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

          <div className="sd-pos-summary">
            <div className="sd-pos-summary-row">
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>

            <label className="sd-pos-summary-row">
              <span>Discount (INR)</span>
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

          {config && config.currency !== "INR" && (
            <p role="alert" className="sd-pos-error">
              Checkout currently supports INR only.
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
          </div>

          
          <button
            className="sd-pos-checkout"
            disabled={!canCheckout}
            onClick={completeSale}
          >
            {saving ? "Processing Sale..." : "Complete Sale"}
          </button>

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
    </section>
  );
}

