"use client";

import { useEffect, useRef, useState, type UIEvent } from "react";
import previewWorker from "./spreadsheet-preview.worker.ts?worker&url";
import type { SpreadsheetReply, SpreadsheetRequest } from "./spreadsheet-preview.worker";

const rowHeight = 36;
const columnWidth = 144;
const rowLabelWidth = 52;
const firstCell = { sheet: 0, row: 1, column: 1 };

function columnName(number: number) {
  let name = "";
  for (let column = number; column > 0; column = Math.floor((column - 1) / 26)) {
    name = String.fromCharCode(65 + (column - 1) % 26) + name;
  }
  return name;
}

export function WorkSpreadsheetPreview({ url }: { url: string }) {
  const worker = useRef<Worker | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const requested = useRef(firstCell);
  const [result, setResult] = useState<SpreadsheetReply>();
  const [pending, setPending] = useState(true);
  const [cell, setCell] = useState<{ address: string; text: string }>();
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
        const reply = event.data;
        const target = requested.current;
        if (!("error" in reply) && (reply.sheet !== target.sheet || reply.row !== target.row || reply.column !== target.column)) return;
        setResult(reply);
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
    const target = requested.current;
    if (target.sheet === sheet && target.row === row && target.column === column) return;
    requested.current = { sheet, row, column };
    setPending(true);
    worker.current?.postMessage(requested.current satisfies SpreadsheetRequest);
  }
  const page = result;
  const sheet = page.sheets[page.sheet];
  const columns = page.values[0]?.length ?? 0;
  function scrollSheet(event: UIEvent<HTMLDivElement>) {
    if (requested.current.sheet !== page.sheet) return;
    const { scrollTop, scrollLeft } = event.currentTarget;
    const row = Math.max(1, Math.min(Math.floor(scrollTop / (rowHeight * 12)) * 12 - 5, sheet.rows - page.rowsPerPage + 1));
    const column = Math.max(1, Math.min(Math.floor(scrollLeft / (columnWidth * 3)) * 3, sheet.columns - page.columnsPerPage + 1));
    navigate(page.sheet, row, column);
  }
  return <section className="work-office-preview" aria-label="Xem bảng tính Excel" aria-busy={pending}>
    <div className="work-office-toolbar">
      <label><span>Trang tính</span> <select aria-label="Trang tính" value={page.sheet} disabled={pending}
        onChange={event => {
          navigate(Number(event.currentTarget.value), 1, 1);
          scroll.current?.scrollTo(0, 0);
          setCell(undefined);
        }}>
        {page.sheets.map((item, index) => <option key={index} value={index}>{item.name}</option>)}
      </select></label>
      {page.values.length > 0 && <small>{sheet.rows} hàng · {sheet.columns} cột</small>}
    </div>
    <div className="work-preview-scroll work-sheet-scroll" tabIndex={0} aria-label={sheet.name} ref={scroll} onScroll={scrollSheet}>
      {page.values.length && columns ? <div className="work-sheet-extent"
        style={{ width: rowLabelWidth + sheet.columns * columnWidth, height: (sheet.rows + 1) * rowHeight }}>
        <table className="work-sheet-table" aria-label={sheet.name}
          style={{ left: (page.column - 1) * columnWidth, top: (page.row - 1) * rowHeight, width: rowLabelWidth + columns * columnWidth }}>
          <colgroup><col style={{ width: rowLabelWidth }} />{Array.from({ length: columns }, (_, index) =>
            <col key={index} style={{ width: columnWidth }} />)}</colgroup>
          <thead><tr><th aria-label="Hàng" />
            {Array.from({ length: columns }, (_, index) => <th key={index} scope="col">{columnName(page.column + index)}</th>)}
          </tr></thead>
          <tbody>{page.values.map((row, offset) => <tr key={page.row + offset}>
            <th scope="row">{page.row + offset}</th>
            {row.map((text, index) => {
              const address = `${columnName(page.column + index)}${page.row + offset}`;
              return <td key={address}>{text && <button type="button" title={text} onClick={() => setCell({ address, text })}>{text}</button>}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div> : <p className="work-preview-message">Trang tính trống</p>}
    </div>
    {cell && <output className="work-sheet-cell"><strong>{cell.address}</strong> {cell.text}</output>}
  </section>;
}
