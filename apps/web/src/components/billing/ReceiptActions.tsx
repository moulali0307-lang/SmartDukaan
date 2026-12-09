import { useState } from "react";
import { Printer, MessageCircle, Copy } from "lucide-react";
import "./ReceiptActions.css";

interface Receipt {
  invoiceNumber: string;
  subtotal: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
}

interface Props {
  receipt: Receipt;
}

const money = (value: string | number) =>
  Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

export default function ReceiptActions({ receipt }: Props) {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  const receiptText = [
    "SMART DUKAAN",
    "Payment Receipt",
    "Invoice: " + receipt.invoiceNumber,
    "------------------------",
    "Subtotal: " + money(receipt.subtotal),
    "Discount: " + money(receipt.discountAmount),
    "Tax: " + money(receipt.taxAmount),
    "------------------------",
    "Recorded Payment: " + money(receipt.totalAmount),
    "Thank you for shopping with us!",
  ].join("\n");

  function shareWhatsApp() {
    setMessage("");

    let number = phone.replace(/\D/g, "");

    if (number.length === 10) {
      number = "91" + number;
    }

    if (number && !/^[1-9]\d{7,14}$/.test(number)) {
      setMessage("Enter a valid mobile number.");
      return;
    }

    window.open(
      "https://wa.me/" + number +
      "?text=" + encodeURIComponent(receiptText),
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function copyReceipt() {
    try {
      await navigator.clipboard.writeText(receiptText);
      setMessage("Receipt copied successfully.");
    } catch {
      setMessage("Unable to copy receipt.");
    }
  }

  function printReceipt(width: 58 | 80) {
    setMessage("");

    const popup = window.open(
      "",
      "_blank",
      "width=450,height=650"
    );

    if (!popup) {
      setMessage("Allow popups to print the receipt.");
      return;
    }

    popup.opener = null;

    const doc = popup.document;
    doc.title = "Receipt " + receipt.invoiceNumber;

    const style = doc.createElement("style");

    style.textContent = `
      @page {
        margin: 3mm;
      }

      body {
        width: ${width - 6}mm;
        margin: 0;
        color: black;
        background: white;
        font-family: monospace;
        font-size: 12px;
      }

      pre {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        line-height: 1.7;
      }
    `;

    doc.head.appendChild(style);

    const content = doc.createElement("pre");
    content.textContent = receiptText;

    doc.body.appendChild(content);

    popup.focus();
    popup.print();
  }

  return (
    <div className="sdra-panel">
      <h4>Receipt Actions</h4>

      <div className="sdra-print-grid">
        <button
          type="button"
          onClick={() => printReceipt(58)}
        >
          <Printer size={17} />
          Print 58 mm
        </button>

        <button
          type="button"
          onClick={() => printReceipt(80)}
        >
          <Printer size={17} />
          Print 80 mm
        </button>
      </div>

      <label className="sdra-label">
        Customer WhatsApp Number
        <input
          type="tel"
          value={phone}
          maxLength={20}
          autoComplete="off"
          placeholder="Optional mobile number"
          onChange={event => setPhone(event.target.value)}
        />
      </label>

      <button
        type="button"
        className="sdra-whatsapp"
        onClick={shareWhatsApp}
      >
        <MessageCircle size={18} />
        Share on WhatsApp
      </button>

      <button
        type="button"
        onClick={() => void copyReceipt()}
      >
        <Copy size={17} />
        Copy Receipt
      </button>

      {message && (
        <p role="status">{message}</p>
      )}
    </div>
  );
}