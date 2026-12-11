type ReportRow = Record<string, unknown>;

interface ExportOptions {
  currency: string;
  timezone: string;
  title: string;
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

function cellValue(value: unknown, key = ""):
  string | number | boolean {

  if (value === null || value === undefined) {
    return "Unavailable";
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }

  if (typeof value === "boolean") return value;

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  const text = String(value);

  if (
    /amount|sales|price|cost|profit|expense|paid|tax|discount|balance|revenue|margin|quantity|stock|outstanding|payable|receivable|averageBill/i.test(key) &&
    !/id|phone|barcode|sku|date|name|month/i.test(key) &&
    /^-?\d+(\.\d+)?$/.test(text) &&
    text.replace(/[-.]/g, "").length <= 15
  ) {
    return Number(text);
  }

  return text;
}

export async function exportReportExcel(
  options: ExportOptions
) {
  const ExcelJS = await import("exceljs");

  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Mana Business";
  workbook.created = new Date();

  const usedNames = new Set<string>();

  function sheetName(name: string) {
    const base = label(name)
      .replace(/[\[\]*?:/\\]/g, " ")
      .replace(/^'+|'+$/g, "")
      .trim().slice(0, 31) || "Report";

    let result = base;
    let index = 2;

    while (usedNames.has(result.toLowerCase())) {
      const suffix = ` ${index++}`;
      result = base.slice(0, 31 - suffix.length) + suffix;
    }

    usedNames.add(result.toLowerCase());

    return result;
  }

  function createSheet(
    name: string,
    headers: string[],
    rows: (string | number | boolean)[][]
  ) {
    const sheet = workbook.addWorksheet(sheetName(name));
    const width = Math.max(headers.length, 2);

    sheet.mergeCells(1, 1, 1, width);

    const heading = sheet.getCell("A1");

    heading.value = "MANA BUSINESS | " + options.title;

    heading.font = {
      bold: true,
      size: 16,
      color: { argb: "FFFFFFFF" },
    };

    heading.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF166534" },
    };

    heading.alignment = {
      vertical: "middle",
      horizontal: "left",
    };

    sheet.getRow(1).height = 34;

    sheet.mergeCells(2, 1, 2, width);

    sheet.getCell("A2").value =
      options.title === "Inventory Report" ||
      options.title === "Outstanding Balances"
        ? "Current snapshot"
        : `Period: ${options.from} to ${options.to}`;

    sheet.getCell("A2").font = {
      italic: true,
      color: { argb: "FF64748B" },
    };

    sheet.mergeCells(3, 1, 3, width);

    sheet.getCell("A3").value =
      `Currency: ${options.currency} | Timezone: ${options.timezone}`;

    sheet.getCell("A3").font = {
      bold: true,
      color: { argb: "FF166534" }
    };

    sheet.getCell("A3").alignment = {
      vertical: "middle",
      wrapText: true
    };

    sheet.getRow(3).height = 30;

    sheet.getRow(4).values = headers;
    sheet.getRow(4).height = 25;

    sheet.getRow(4).eachCell(cell => {
      cell.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF334155" },
      };
    });

    for (const values of rows) {
      const row = sheet.addRow(values);

      row.height = 22;

      row.eachCell(cell => {
        cell.alignment = {
          vertical: "middle",
          wrapText: true,
        };

        if (row.number % 2 === 0) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF0FDF4" },
          };
        }

        if (typeof cell.value === "number") {
          cell.numFmt = "#,##0.00#";
        }
      });
    }

    for (let i = 1; i <= headers.length; i++) {
      const lengths = rows.map(row =>
        String(row[i - 1] ?? "").length
      );

      sheet.getColumn(i).width = Math.min(
        55,
        Math.max(
          16,
          (headers[i - 1]?.length ?? 0) + 4,
          ...lengths.map(length => length + 3)
        )
      );
    }

    sheet.views = [{
      state: "frozen",
      ySplit: 4,
    }];

    if (rows.length && headers.length) {
      sheet.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: 4 + rows.length, column: headers.length },
      };
    }

    sheet.pageSetup = {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };

    return sheet;
  }

  createSheet(
    "Summary",
    ["Metric", "Value"],
    options.metrics.map(metric => [
      label(metric.key),
      cellValue(metric.value, metric.key),
    ])
  );

  for (const section of options.sections) {
    const keys = [...new Set(
      section.rows.flatMap(row => Object.keys(row))
    )].filter(key =>
      !/^(id|storeId|userId|customerId|supplierId|productId)$/i.test(key)
    );

    if (!keys.length) continue;

    createSheet(
      section.name,
      keys.map(label),
      section.rows.map(row =>
        keys.map(key => cellValue(row[key], key))
      )
    );
  }

  if (options.notes.length) {
    createSheet(
      "Report Notes",
      ["Note"],
      options.notes.map(note => [note])
    );
  }

  const buffer = await workbook.xlsx.writeBuffer();

  const bytes = new Uint8Array(buffer.byteLength);
  bytes.set(new Uint8Array(buffer));

  const blob = new Blob([bytes.buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;

  link.download =
    options.title.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-") +
    "-" + options.from + "-" + options.to + ".xlsx";

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
