interface ReceiptDetails {
  id: string;
  customerName: string;
  customerPhone: string | null;
  amount: number | string;
  paymentMethod: string | null;
  createdAt: string;
}

const money = (amount: number | string) =>
  Number(amount).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

export function printCreditReceipt(details: ReceiptDetails, currency: string) {
  const popup = window.open("", "_blank", "width=480,height=700");

  if (!popup) {
    alert("Please allow popups to print the receipt.");
    return;
  }

  popup.opener = null;

  const doc = popup.document;

  doc.title = "Mana Business - Payment Receipt";

  const style = doc.createElement("style");

  style.textContent = `
    body {
      font-family: Arial, sans-serif;
      color: #172033;
      padding: 24px;
      max-width: 380px;
      margin: auto;
    }
    h1, h2, .footer { text-align: center; }
    h1 { font-size: 24px; }
    h2 { font-size: 17px; }
    p { font-size: 14px; line-height: 1.6; }
    .amount {
      font-size: 30px;
      font-weight: bold;
      text-align: center;
      padding: 20px;
      border: 1px dashed #999;
    }
    .footer {
      font-size: 12px;
      margin-top: 25px;
    }
  `;

  doc.head.appendChild(style);

  function add(tag: string, value: string, className = "") {
    const element = doc.createElement(tag);
    element.textContent = value;
    element.className = className;
    doc.body.appendChild(element);
  }

  add("h1", "MANA BUSINESS");
  add("h2", "PAYMENT RECEIPT");
  add("hr", "");

  add("p", "Receipt ID: " + details.id);
  add("p", "Customer: " + details.customerName);
  add("p", "Phone: " + (details.customerPhone ?? "-"));
  add("p", "Date: " + new Date(details.createdAt)
    .toLocaleString("en-IN"));
  add("p", "Payment Method: " + (details.paymentMethod ?? "-"));

  add("div", new Intl.NumberFormat(currency === "INR" ? "en-IN" : currency === "GBP" ? "en-GB" : "en-US", { style: "currency", currency }).format(Number(details.amount)), "amount");
  add("p", "Payment received successfully.", "footer");
  add("p", "Thank you for your payment!", "footer");

  popup.focus();
  popup.print();
}

export function sendCreditReminder(
  customerName: string,
  customerPhone: string | null,
  outstanding: number
) {
  if (outstanding <= 0) {
    alert("No outstanding payment.");
    return;
  }

  let phone = (customerPhone ?? "").replace(/\D/g, "");

  if (/^0[6-9]\d{9}$/.test(phone)) {
    phone = phone.slice(1);
  }

  if (/^[6-9]\d{9}$/.test(phone)) {
    phone = "91" + phone;
  }

  if (!/^91[6-9]\d{9}$/.test(phone)) {
    alert("Please update the customer's valid Indian mobile number.");
    return;
  }

  const message = [
    "Hello " + customerName + ",",
    "",
    "This is a friendly payment reminder.",
    "Your outstanding balance is " + money(outstanding) + ".",
    "",
    "Kindly clear the pending amount at your convenience.",
    "",
    "Thank you,",
    "Mana Business",
  ].join("\n");

  window.open(
    "https://wa.me/" + phone +
      "?text=" + encodeURIComponent(message),
    "_blank",
    "noopener,noreferrer"
  );
}
