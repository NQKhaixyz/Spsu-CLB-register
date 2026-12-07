import ExcelJS from "exceljs";
import { previewOfficeArchive } from "../lib/office-preview-archive";

export const spreadsheetPageRows = 40;
export const spreadsheetPageColumns = 12;
export type SpreadsheetPage = {
  sheets: { name: string; rows: number; columns: number }[];
  sheet: number;
  row: number;
  column: number;
  rowsPerPage: number;
  columnsPerPage: number;
  values: string[][];
};
export type SpreadsheetRequest = { bytes: ArrayBuffer } | { sheet: number; row: number; column: number };
export type SpreadsheetReply = SpreadsheetPage | { error: string };

let book: ExcelJS.Workbook | undefined;
const dateFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", dateStyle: "short" });

self.onmessage = async (event: MessageEvent<SpreadsheetRequest>) => {
  try {
    const request = event.data;
    if ("bytes" in request) {
      previewOfficeArchive(new Uint8Array(request.bytes), () => false);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(request.bytes);
      book = workbook;
    }
    const position = "bytes" in request ? { sheet: 0, row: 1, column: 1 } : request;
    const sheet = book?.worksheets[position.sheet];
    if (!book || !sheet) throw new Error("Tệp Excel không có trang tính để xem.");
    const rows = Math.max(0, Math.min(sheet.rowCount - position.row + 1, spreadsheetPageRows));
    const columns = Math.max(0, Math.min(sheet.columnCount - position.column + 1, spreadsheetPageColumns));
    const values = Array.from({ length: rows }, (_, offset) => {
      const row = sheet.getRow(position.row + offset);
      return Array.from({ length: columns }, (_, column) => {
        const cell = row.getCell(position.column + column);
        const value = cell.value;
        if (value instanceof Date && Number.isFinite(value.getTime())) return dateFormat.format(value);
        return cell.text.slice(0, 4000);
      });
    });
    const result: SpreadsheetPage = {
      ...position, values, rowsPerPage: spreadsheetPageRows, columnsPerPage: spreadsheetPageColumns,
      sheets: book.worksheets.map(sheet => ({ name: sheet.name, rows: sheet.rowCount, columns: sheet.columnCount })),
    };
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ error: error instanceof Error && /^(Tệp quá lớn|Tệp Excel không có)/.test(error.message)
      ? error.message : "Không đọc được trang tính Excel." } satisfies SpreadsheetReply);
  }
};
