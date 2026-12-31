import "server-only";
import pdfmake from "pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";
import { strToU8, zipSync } from "fflate";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import type { ReportData, ReportFilters } from "@/lib/reports/data";
import { getLagosDate } from "@/lib/dates";
import { formatNairaFromMinorUnits } from "@/lib/money";

const columns: Array<{ key: keyof ReportData["rows"][number]; label: string }> = [
  { key: "date", label: "Date" },
  { key: "cycle", label: "Cycle" },
  { key: "participant", label: "Participant" },
  { key: "details", label: "Details" },
  { key: "expected", label: "Expected (NGN)" },
  { key: "received", label: "Received / adjustment (NGN)" },
  { key: "balance", label: "Balance (NGN)" },
  { key: "status", label: "Status" },
  { key: "method", label: "Payment method" },
  { key: "reference", label: "Reference" },
];

function summaryMoney(value: string | null) {
  return value === null ? "Not applicable" : formatNairaFromMinorUnits(value);
}

function xmlEscape(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[<>&'"]/g, character => {
    switch (character) {
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case "'": return "&apos;";
      default: return "&quot;";
    }
  });
}

function columnName(index: number) {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function spreadsheetRow(values: string[], rowNumber: number) {
  const cells = values.map((value, index) => {
    const reference = `${columnName(index)}${rowNumber}`;
    return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  }).join("");
  return `<row r="${rowNumber}">${cells}</row>`;
}

export function makeXlsx(report: ReportData) {
  const rows = [
    spreadsheetRow([report.title], 1),
    spreadsheetRow([
      "Expected (NGN)", summaryMoney(report.summary.expectedMinor),
      "Net received (NGN)", formatNairaFromMinorUnits(report.summary.receivedMinor),
      "Outstanding (NGN)", summaryMoney(report.summary.balanceMinor),
      "Report rows", String(report.summary.recordCount),
    ], 2),
    spreadsheetRow([report.note], 3),
    spreadsheetRow(columns.map(column => column.label), 4),
    ...report.rows.map((row, index) => spreadsheetRow(columns.map(column => row[column.key]), index + 5)),
  ].join("");
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  return zipSync({
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(rootRels),
    "xl/workbook.xml": strToU8(workbook),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRels),
    "xl/worksheets/sheet1.xml": strToU8(worksheet),
  }, { level: 6 });
}

export async function makePdf(report: ReportData) {
  const font = (name: string) => {
    const contents = pdfFonts[name];
    if (typeof contents !== "string") throw new Error(`The PDF font ${name} is unavailable.`);
    return Buffer.from(contents, "base64");
  };
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy(() => false);
  pdfmake.setFonts({
    Roboto: {
      normal: font("Roboto-Regular.ttf"),
      bold: font("Roboto-Medium.ttf"),
      italics: font("Roboto-Italic.ttf"),
      bolditalics: font("Roboto-MediumItalic.ttf"),
    },
  });
  const tableBody = [
    columns.map(column => column.label),
    ...report.rows.map(row => columns.map(column => row[column.key])),
  ];
  const definition: TDocumentDefinitions = {
    pageSize: "A4",
    pageOrientation: "landscape",
    pageMargins: [24, 34, 24, 34],
    defaultStyle: { font: "Roboto", fontSize: 7 },
    content: [
      { text: report.title, style: "title" },
      {
        text: `Expected ${summaryMoney(report.summary.expectedMinor)}   ·   Net received ${formatNairaFromMinorUnits(report.summary.receivedMinor)}   ·   Outstanding ${summaryMoney(report.summary.balanceMinor)}   ·   ${report.summary.recordCount} rows`,
        margin: [0, 0, 0, 8],
      },
      { text: report.note, color: "#596b63", margin: [0, 0, 0, 12] },
      {
        table: { headerRows: 1, widths: Array(columns.length).fill("*"), body: tableBody },
        layout: "lightHorizontalLines",
      },
    ],
    styles: { title: { fontSize: 15, bold: true, margin: [0, 0, 0, 8] } },
  };
  return pdfmake.createPdf(definition).getBuffer();
}

export function reportFilename(filters: ReportFilters, extension: "xlsx" | "pdf") {
  return `tallyday-${filters.report.replaceAll("_", "-")}-${getLagosDate()}.${extension}`;
}
