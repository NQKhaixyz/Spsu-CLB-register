"use client";

import { useEffect, useRef, useState } from "react";
import previewWorker from "./spreadsheet-preview.worker.ts?worker&url";
import type { SpreadsheetReply, SpreadsheetRequest } from "./spreadsheet-preview.worker";
import { Button } from "./ui";

function columnName(number: number) {
  let name = "";
  for (let column = number; column > 0; column = Math.floor((column - 1) / 26)) {
    name = String.fromCharCode(65 + (column - 1) % 26) + name;
  }
  return name;
}

export function WorkSpreadsheetPreview({ url }: { url: string }) {
  const worker = useRef<Worker | null>(null);
  const [result, setResult] = useState<SpreadsheetReply>();
  const [pending, setPending] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const fail = () => {
      if (controller.signal.aborted) return;
      setResult({ error: "Không đọc được trang tính Excel." });
      setPending(false);
    };
    try {
      const parser = new Worker(previewWorker, { type: "module" });
      worker.current = parser;
      parser.onmessage = (event: MessageEvent<SpreadsheetReply>) => {
        if (controller.signal.aborted) return;
        setResult(event.data);
        setPending(false);
      };
      parser.onerror = fail;
      fetch(url, { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error("Không tải được tệp");
        const bytes = await response.arrayBuffer();
        if (!controller.signal.aborted) parser.postMessage({ bytes } satisfies SpreadsheetRequest, [bytes]);
      }).catch(fail);
    } catch {
      fail();
    }
    return () => { controller.abort(); worker.current?.terminate(); worker.current = null; };
  }, [url]);

  if (!result) return <p className="work-preview-message" role="status">Đang mở trang tính…</p>;
  if ("error" in result) return <p className="work-preview-message" role="alert">{result.error}</p>;

  function navigate(sheet: number, row: number, column: number) {
    setPending(true);
    worker.current?.postMessage({ sheet, row, column } satisfies SpreadsheetRequest);
  }
  const page = result;
  const sheet = page.sheets[page.sheet];
  const columns = page.values[0]?.length ?? 0;
  return <section className="work-office-preview" aria-label="Xem bảng tính Excel" aria-busy={pending}>
    <div className="work-office-toolbar">
      <label><span>Trang tính</span> <select aria-label="Trang tính" value={page.sheet} disabled={pending}
        onChange={event => navigate(Number(event.currentTarget.value), 1, 1)}>
        {page.sheets.map((item, index) => <option key={index} value={index}>{item.name}</option>)}
      </select></label>
      <div className="work-office-nav">
        <Button variant="secondary" disabled={pending || page.row <= 1} onClick={() => navigate(page.sheet, page.row - page.rowsPerPage, page.column)}>Hàng trước</Button>
        <Button variant="secondary" disabled={pending || page.row + page.rowsPerPage > sheet.rows}
          onClick={() => navigate(page.sheet, page.row + page.rowsPerPage, page.column)}>Hàng sau</Button>
        <Button variant="secondary" disabled={pending || page.column <= 1} onClick={() => navigate(page.sheet, page.row, page.column - page.columnsPerPage)}>Cột trước</Button>
        <Button variant="secondary" disabled={pending || page.column + page.columnsPerPage > sheet.columns}
          onClick={() => navigate(page.sheet, page.row, page.column + page.columnsPerPage)}>Cột sau</Button>
      </div>
      {page.values.length > 0 && <small role="status">Hàng {page.row}–{page.row + page.values.length - 1} / {sheet.rows}</small>}
    </div>
    <div className="work-preview-scroll" tabIndex={0} aria-label={sheet.name}>
      {page.values.length && columns ? <table className="work-sheet-table" aria-label={sheet.name}>
        <thead><tr><th aria-label="Hàng" />
          {Array.from({ length: columns }, (_, index) => <th key={index} scope="col">{columnName(page.column + index)}</th>)}
        </tr></thead>
        <tbody>{page.values.map((row, offset) => <tr key={offset}>
          <th scope="row">{page.row + offset}</th>
          {row.map((cell, index) => <td key={index}>{cell}</td>)}
        </tr>)}</tbody>
      </table> : <p className="work-preview-message">Trang tính trống</p>}
    </div>
  </section>;
}
