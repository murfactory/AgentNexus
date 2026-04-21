import ExcelJS from "exceljs";

export interface ExcelExtractResult {
  text: string;
  sheetCount: number;
  rowCount: number;
}

export async function extractExcelText(buffer: Buffer): Promise<ExcelExtractResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);

  const parts: string[] = [];
  let totalRows = 0;
  let sheetCount = 0;

  workbook.eachSheet((sheet) => {
    sheetCount++;
    parts.push(`\n\n## Sheet: ${sheet.name}\n`);

    const headers: string[] = [];
    sheet.getRow(1).eachCell({ includeEmpty: false }, (cell) => {
      headers.push(cellText(cell.value));
    });
    if (headers.length > 0) {
      parts.push(headers.join(" | "));
      parts.push(headers.map(() => "---").join(" | "));
    }

    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1 && headers.length > 0) return;
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        cells.push(cellText(cell.value));
      });
      if (cells.length > 0) parts.push(cells.join(" | "));
      totalRows++;
    });
  });

  return {
    text: parts.join("\n").trim(),
    sheetCount,
    rowCount: totalRows,
  };
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && value !== null) {
    const v = value as { richText?: { text: string }[]; text?: string; result?: unknown; hyperlink?: string };
    if (Array.isArray(v.richText)) return v.richText.map((rt) => rt.text).join("");
    if (typeof v.text === "string") return v.text;
    if (v.result !== undefined) return cellText(v.result);
    if (typeof v.hyperlink === "string") return v.hyperlink;
  }
  return String(value);
}
