import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
import { Printer, MessageCircle, Copy } from "lucide-react";
import "./ReceiptActions.css";

interface Receipt {
  currency?: string | null;
  invoiceNumber: string;
  createdAt?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  items?: { productName: string; quantity: string | number; unit: string; unitPrice: string | number; lineTotal: string | number }[];
  payments?: { method: string; amount: string | number }[];
  subtotal: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
}

interface Props {
  receipt: Receipt;
}



export default function ReceiptActions({ receipt }: Props) {
  const invoiceCurrency =
    receipt.currency?.trim().toUpperCase() || null;

  const money = (value: string | number) => {
    if (!invoiceCurrency || !/^[A-Z]{3}$/.test(invoiceCurrency)) {
      return String(value) + " (currency unknown)";
    }

    return new Intl.NumberFormat(
      invoiceCurrency === "INR" ? "en-IN" : "en-US",
      {
        style: "currency",
        currency: invoiceCurrency,
        currencyDisplay: "code"
      }
    ).format(Number(value));
  };

  const [phone, setPhone] = useState(receipt.customerPhone ?? "");
  const [message, setMessage] = useState("");

  const [branding, setBranding] = useState<{name:string;address?:string|null;phone?:string|null;gstin?:string|null;currency:string}|null>(null);
  const [brandError, setBrandError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{success:boolean;data:{store:{name:string;address?:string|null;phone?:string|null;gstin?:string|null;currency:string}}}>("/api/auth/me", {signal:controller.signal})
      .then(r => { if (!controller.signal.aborted) { if (r.data?.store?.name) setBranding(r.data.store); else setBrandError(true); } })
      .catch(() => { if (!controller.signal.aborted) setBrandError(true); });
    return () => controller.abort();
  }, []);
  const receiptText = [
    branding?.name ?? "MANA BUSINESS",
    ...(branding?.address ? [branding.address] : []),
    ...(branding?.phone ? ["Shop phone: " + branding.phone] : []),
    ...(branding?.gstin ? ["GSTIN: " + branding.gstin] : []),
    receipt.items?.length ? "SALES INVOICE" : "Payment Receipt",
    "Invoice: " + receipt.invoiceNumber,
    "Currency: " + (invoiceCurrency ?? "Unknown"),
    ...(receipt.createdAt ? ["Date: " + new Date(receipt.createdAt).toLocaleString("en-IN")] : []),
    ...(receipt.customerName ? ["Customer: " + receipt.customerName] : []),
    ...(receipt.items?.length ? ["------------------------", ...receipt.items.flatMap((item, index) => [
      `${index + 1}. ${item.productName}`,
      `${item.quantity} ${item.unit} x ${money(item.unitPrice)} = ${money(item.lineTotal)}`
    ])] : ["Item details unavailable"]),
    "------------------------",
    "Subtotal: " + money(receipt.subtotal),
    "Discount: " + money(receipt.discountAmount),
    "Tax: " + money(receipt.taxAmount),
    "------------------------",
    "Grand Total: " + money(receipt.totalAmount),
    ...(receipt.payments?.map(payment => `${payment.method}: ${money(payment.amount)}`) ?? []),
    "Thank you for shopping with us!",
    "Powered by Mana Business",
  ].join("\n");

  async function downloadInvoicePdf() {
    if (!branding || !receipt.items?.length) {
      setMessage("Shop or item details unavailable. Please reopen the invoice.");
      return;
    }
    setMessage("Preparing PDF...");
    try {
      const { jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const currency = invoiceCurrency ?? "Unknown";
      const amount = (v: string | number) => money(v).replace(/\u00a0/g, " ");
      const metadata = [branding.name, "Currency: " + currency, branding.address, branding.phone ? "Phone: " + branding.phone : "", branding.gstin ? "GSTIN: " + branding.gstin : "", "Invoice: " + receipt.invoiceNumber, receipt.createdAt ? "Date: " + new Date(receipt.createdAt).toLocaleString("en-IN") : "", receipt.customerName ? "Customer: " + receipt.customerName : ""].filter(Boolean).map(String);
      doc.setFillColor(6,95,70); doc.rect(0,0,210,26,"F");
      doc.setTextColor(255,255,255); doc.setFontSize(20); doc.text("SALES INVOICE",14,17);
      autoTable(doc,{startY:32,body:metadata.map(v=>[v]),theme:"plain",styles:{fontSize:10,cellPadding:2,overflow:"linebreak"},margin:{left:14,right:14,top:14,bottom:18}});
      const endY = () => (doc as typeof doc & {lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY ?? 40;
      autoTable(doc,{startY:endY()+6,head:[["Product","Quantity","Rate","Amount"]],body:receipt.items.map(i=>[i.productName,`${i.quantity} ${i.unit}`,amount(i.unitPrice),amount(i.lineTotal)]),theme:"grid",headStyles:{fillColor:[6,95,70]},styles:{fontSize:10,cellPadding:3,overflow:"linebreak"},columnStyles:{2:{halign:"right"},3:{halign:"right"}},margin:{left:14,right:14,top:14,bottom:18},rowPageBreak:"avoid"});
      let y = endY()+8;
      if(y>245){doc.addPage();y=14;}
      autoTable(doc,{startY:y,body:[["Subtotal",amount(receipt.subtotal)],["Discount",amount(receipt.discountAmount)],["Tax",amount(receipt.taxAmount)],["GRAND TOTAL",amount(receipt.totalAmount)],...(receipt.payments??[]).map(p=>["Recorded " + p.method,amount(p.amount)])],theme:"grid",styles:{fontSize:10,cellPadding:3},columnStyles:{1:{halign:"right"}},margin:{left:80,right:14,top:14,bottom:18},didParseCell: d=>{if(d.section==="body" && d.row.index===3){d.cell.styles.fillColor=[6,95,70];d.cell.styles.textColor=[255,255,255];d.cell.styles.fontStyle="bold";}}});
      const pages=doc.getNumberOfPages();
      for(let p=1;p<=pages;p++){doc.setPage(p);doc.setFontSize(9);doc.setTextColor(100,116,139);doc.text("Powered by Mana Business",14,287);doc.text(`${p} / ${pages}`,196,287,{align:"right"});}
      doc.save("Invoice-" + receipt.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g,"-") + ".pdf");
      setMessage("PDF download requested.");
    } catch { setMessage("Unable to generate PDF. Use Print A4 / Save as PDF instead."); }
  }

  function shareWhatsApp() {
    setMessage("");


    const rawPhone = phone.trim();
    let number = rawPhone.replace(/\D/g, "");

    if (rawPhone.startsWith("00")) {
      number = number.slice(2);
    } else if (
      invoiceCurrency === "INR" &&
      !rawPhone.startsWith("+") &&
      /^[6-9]\d{9}$/.test(number)
    ) {
      number = "91" + number;
    } else if (
      rawPhone &&
      !rawPhone.startsWith("+") &&
      !(invoiceCurrency === "INR" && /^91[6-9]\d{9}$/.test(number))
    ) {
      setMessage("Enter the full international number with country code.");
      return;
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

  function printReceipt(width: 58 | 80 | 210) {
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

    const add = (parent: HTMLElement, tag: string, value = "", cls = "") => {
      const el = doc.createElement(tag);
      el.textContent = value;
      if (cls) el.className = cls;
      parent.appendChild(el);
      return el;
    };
    if (width === 210) {
      style.textContent = `@page{size:A4;margin:15mm} *{box-sizing:border-box} body{font:13px Arial,sans-serif;color:#172033;margin:0;background:white} .brand{border-bottom:3px solid #047857;padding:0 0 18px;margin-bottom:22px} h1{font-size:28px;color:#065f46;margin:0 0 8px} h2{font-size:16px;letter-spacing:2px;margin:0 0 12px} p{margin:5px 0;overflow-wrap:anywhere} .meta{background:#f0fdf4;padding:14px;margin-bottom:20px;border:1px solid #bbf7d0} table{width:100%;border-collapse:collapse;table-layout:fixed} th,td{padding:11px 7px;border-bottom:1px solid #dbe4e1;text-align:right;overflow-wrap:anywhere} th{background:#065f46;color:white} th:first-child,td:first-child{text-align:left;width:40%} thead{display:table-header-group} tr{break-inside:avoid} .totals{width: min(100%,340px);margin:22px 0 0 auto;break-inside:avoid} .line{display:flex;justify-content:space-between;gap:12px;padding:8px;border-bottom:1px solid #dbe4e1} .grand{background:#065f46;color:white;font-weight:bold;font-size:18px;padding:13px} footer{text-align:center;border-top:1px solid #dbe4e1;margin-top:28px;padding:15px;color:#065f46} @media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
      const header = add(doc.body,"header","","brand");
      add(header,"h1",branding?.name ?? "Mana Business");
      if (branding?.address) add(header,"p",branding.address);
      if (branding?.phone) add(header,"p","Phone: " + branding.phone);
      if (branding?.gstin) add(header,"p","GSTIN: " + branding.gstin);
      add(doc.body,"h2","SALES INVOICE");
      const meta = add(doc.body,"section","","meta");
      add(meta,"p","Invoice: " + receipt.invoiceNumber);
      add(meta,"p","Currency: " + (invoiceCurrency ?? "Unknown"));
      if (receipt.createdAt) add(meta,"p","Date: " + new Date(receipt.createdAt).toLocaleString("en-IN"));
      if (receipt.customerName) add(meta,"p","Customer: " + receipt.customerName);
      const table = add(doc.body,"table");
      const tr = add(add(table,"thead"),"tr");
      ["Product","Quantity","Rate","Amount"].forEach(v => add(tr,"th",v));
      const tbody = add(table,"tbody");
      for (const item of receipt.items ?? []) {
        const row = add(tbody,"tr");
        [item.productName,`${item.quantity} ${item.unit}`,money(item.unitPrice),money(item.lineTotal)].forEach(v => add(row,"td",v));
      }
      if (!receipt.items?.length) add(doc.body,"p","Item details unavailable.");
      const totals = add(doc.body,"section","","totals");
      const line = (label:string,value:string,grand=false) => {
        const row = add(totals,"div","",grand ? "line grand" : "line");
        add(row,"span",label); add(row,"strong",value);
      };
      line("Subtotal",money(receipt.subtotal));
      line("Discount",money(receipt.discountAmount));
      line("Tax",money(receipt.taxAmount));
      line("Grand total",money(receipt.totalAmount),true);
      for (const payment of receipt.payments ?? []) line("Recorded " + payment.method,money(payment.amount));
      const footer = add(doc.body,"footer");
      add(footer,"strong","Thank you for shopping with us!");
      add(footer,"p","Powered by Mana Business");
    } else {
      style.textContent = `@page{margin:3mm} body{width:${width-6}mm;margin:0;color:#111;background:white;font:11px Arial,sans-serif} h2{text-align:center;font-size:16px;margin:5px 0} pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;font:inherit} `;
      add(doc.body,"h2","SALES RECEIPT");
      add(doc.body,"pre",receiptText);
    }
    popup.focus();
    popup.print();
  }

  return (
    <div className="sdra-panel">
      <h4>Receipt Actions</h4>
      <button type="button" onClick={() => void downloadInvoicePdf()} disabled={!branding || !receipt.items?.length}>Download PDF Invoice</button>
      <div style={{background:"linear-gradient(135deg,#065f46,#047857)",color:"white",padding:16,borderRadius:12,marginBottom:12}}>
        <strong>{branding?.name ?? (brandError ? "Shop details unavailable" : "Loading shop details...")}</strong>
        <p style={{margin:"6px 0"}}>Invoice {receipt.invoiceNumber}</p>
        <strong style={{fontSize:22}}>{money(receipt.totalAmount)}</strong>
      </div>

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

      <button type="button" onClick={() => printReceipt(210)}>
        <Printer size={17} /> Print A4 / Save as PDF
      </button>
      <label className="sdra-label">
        Customer WhatsApp Number
        <input
          type="tel"
          value={phone}
          maxLength={20}
          autoComplete="off"
          placeholder="+ Country code and mobile number"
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
