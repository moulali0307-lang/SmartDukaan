type ReportRow = Record<string, unknown>;

interface PdfOptions {
  currency: string;
  timezone: string;
  title: string;
  shopName: string;
  from: string;
  to: string;
  metrics: {
    key: string;
    value: unknown;
  }[];
  sections: {
    name: string;
    rows: ReportRow[];
  }[];
  notes: string[];
}

function label(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase());
}

function display(value: unknown): string {
  if (value === null || value === undefined) {
    return "Unavailable";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value).replace(/₹/g, "INR ");
}

export async function exportReportPdf(
  options: PdfOptions
) {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable } =
    await import("jspdf-autotable");

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();

  const margin = 14;
  let y = 48;

  const generatedAt = new Date().toLocaleString("en-IN", {
    timeZone: options.timezone,
  });

  const period =
    options.title === "Inventory Report" ||
    options.title === "Outstanding Balances"
      ? "Current snapshot"
      : `Period: ${options.from} to ${options.to}`;

  function header() {
    doc.setFillColor(22, 101, 52);
    doc.rect(0, 0, width, 25, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);

    doc.text("MANA BUSINESS", margin, 11);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);

    doc.text(
      "Business Management System",
      margin,
      18
    );

    doc.text(
      options.shopName.slice(0, 80),
      width - margin,
      11,
      { align: "right" }
    );

    doc.setTextColor(23, 43, 36);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");

    doc.text(options.title, margin, 34);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");

    doc.text(period, margin, 40);

    doc.text(
      `Currency: ${options.currency}`,
      width - margin,
      40,
      { align: "right" }
    );
  }

  function ensureSpace(required: number) {
    if (y + required > height - 18) {
      doc.addPage();
      y = 48;
    }
  }

  function addTable(
    title: string,
    headers: string[],
    rows: string[][]
  ) {
    ensureSpace(25);

    doc.setTextColor(22, 101, 52);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);

    doc.text(title, margin, y);

    autoTable(doc, {
      startY: y + 5,
      head: [headers],
      body: rows,

      theme: "grid",

      margin: {
        top: 48,
        left: margin,
        right: margin,
        bottom: 18,
      },

      styles: {
        font: "helvetica",
        fontSize: 8,
        cellPadding: 3,
        overflow: "linebreak",
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },

      headStyles: {
        fillColor: [22, 101, 52],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },

      alternateRowStyles: {
        fillColor: [240, 253, 244],
      },

      showHead: "everyPage",
      rowPageBreak: "avoid",
    });

    const tableDoc = doc as typeof doc & {
      lastAutoTable?: { finalY: number };
    };

    y = (tableDoc.lastAutoTable?.finalY ?? y + 15) + 12;
  }

  if (options.metrics.length) {
    addTable(
      "Report Summary",
      ["Particulars", "Value"],
      options.metrics.map(metric => [
        label(metric.key),
        display(metric.value),
      ])
    );
  }

  for (const section of options.sections) {
    const keys = [...new Set(
      section.rows.flatMap(row => Object.keys(row))
    )].filter(key =>
      !/^(id|storeId|userId|customerId|supplierId|productId)$/i.test(key)
    );

    if (!section.rows.length || !keys.length) {
      ensureSpace(18);

      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);

      doc.text(
        label(section.name) + ": No records found.",
        margin,
        y
      );

      y += 12;
      continue;
    }

    addTable(
      label(section.name),
      keys.map(label),
      section.rows.map(row =>
        keys.map(key => display(row[key]))
      )
    );
  }

  if (options.notes.length) {
    addTable(
      "Accounting and Report Notes",
      ["Notes"],
      options.notes.map(note => [display(note)])
    );
  }

  if (
    !options.metrics.length &&
    !options.sections.length &&
    !options.notes.length
  ) {
    doc.setFontSize(10);
    doc.text("No report data available.", margin, y);
  }

  const pageCount = doc.getNumberOfPages();

  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);

    header();

    doc.setDrawColor(203, 213, 225);

    doc.line(
      margin,
      height - 13,
      width - margin,
      height - 13
    );

    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);

    doc.text(
      `Mana Business | ${generatedAt} | ${options.timezone}`,
      margin,
      height - 8
    );

    doc.text(
      `Page ${page} of ${pageCount}`,
      width - margin,
      height - 8,
      { align: "right" }
    );
  }

  const filename = options.title.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

  doc.save(
    `${filename}-${options.from}-${options.to}.pdf`
  );
}
