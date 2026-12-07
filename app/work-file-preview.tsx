"use client";

import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import pdfLibraryUrl from "pdfjs-dist/legacy/build/pdf.min.mjs?url";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { WorkPreviewKind } from "../lib/work-files";
import wordWorkerUrl from "./work-word-preview.worker.ts?worker&url";
import { WorkSpreadsheetPreview } from "./work-spreadsheet-preview";
import { WorkSlidesPreview } from "./work-slides-preview";

function PreviewMessage({ failed = false }: { failed?: boolean }) {
  return <p className="work-preview-message" role={failed ? "alert" : "status"}>
    {failed ? "Không mở được bản xem trước. Bạn có thể tải tệp xuống." : "Đang mở tệp…"}
  </p>;
}

function ImagePreview({ name, url }: { name: string; url: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="work-preview-scroll">
    {failed ? <PreviewMessage failed /> : <img className="work-preview-image" src={url} alt={name} onError={() => setFailed(true)} />}
  </div>;
}

function wordPreviewDocument(html: string) {
  const content = document.createElement("template");
  content.innerHTML = html;
  for (const link of content.content.querySelectorAll("a[href]")) {
    if (!link.getAttribute("href")?.startsWith("#")) link.removeAttribute("href");
  }
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-src 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body{margin:0 auto;padding:clamp(12px,4vw,32px);max-width:52rem;font:16px/1.6 system-ui,sans-serif;color:#253328;overflow-wrap:anywhere}
      h1,h2,h3{line-height:1.25} img{max-width:100%;height:auto}
      table{border-collapse:collapse;max-width:100%} td,th{padding:6px 8px;border:1px solid #d7e0d7;vertical-align:top}
      td p,th p{margin:0}
    </style></head><body>${content.innerHTML}</body></html>`;
}

function WordPreview({ name, url }: { name: string; url: string }) {
  const [source, setSource] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let worker: Worker | undefined;
    function finish() {
      controller.abort();
      worker?.terminate();
      clearTimeout(timeout);
    }
    function fail() {
      if (!controller.signal.aborted) setFailed(true);
      finish();
    }
    const timeout = window.setTimeout(fail, 20000);
    async function open() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Tệp không khả dụng");
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        worker = new Worker(wordWorkerUrl, { type: "module" });
        worker.onerror = fail;
        worker.onmessage = (event: MessageEvent<string | null>) => {
          if (controller.signal.aborted) return;
          if (typeof event.data !== "string") {
            fail();
            return;
          }
          setSource(wordPreviewDocument(event.data));
          finish();
        };
        worker.postMessage(bytes, [bytes]);
      } catch {
        fail();
      }
    }
    void open();
    return finish;
  }, [url]);

  if (source !== undefined) return <iframe className="work-preview-word" title={name} sandbox="" srcDoc={source} />;
  return <PreviewMessage failed={failed} />;
}

function PdfPreview({ url }: { url: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [pageFailed, setPageFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const output = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let closed = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function open() {
      try {
        const engine = await import(/* @vite-ignore */ pdfLibraryUrl) as typeof import("pdfjs-dist");
        if (closed) return;
        engine.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        task = engine.getDocument({ url, disableRange: true, useWasm: false, useSystemFonts: true });
        const document = await task.promise;
        if (!closed) setPdf(document);
      } catch {
        if (!closed) setLoadFailed(true);
      }
    }
    void open();
    return () => {
      closed = true;
      void task?.destroy().catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    const container = scroll.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = output.current;
    if (!pdf || !container || !width) return;
    let closed = false;
    let render: RenderTask | undefined;
    setPageFailed(false);
    container.replaceChildren();
    async function draw(document: PDFDocumentProxy, target: HTMLDivElement) {
      try {
        const sheet = await document.getPage(page);
        if (closed) return;
        const originalWidth = sheet.getViewport({ scale: 1 }).width;
        const viewport = sheet.getViewport({ scale: Math.min(width, originalWidth) / originalWidth * zoom });
        const pixels = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(12e6 / (viewport.width * viewport.height)));
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width * pixels));
        canvas.height = Math.max(1, Math.floor(viewport.height * pixels));
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Trang ${page}`);
        render = sheet.render({ canvas, viewport, transform: [pixels, 0, 0, pixels, 0, 0] });
        await render.promise;
        if (!closed) target.replaceChildren(canvas);
      } catch {
        if (!closed) setPageFailed(true);
      }
    }
    void draw(pdf, container);
    return () => {
      closed = true;
      render?.cancel();
    };
  }, [pdf, width, page, zoom]);

  function changePage(next: number) {
    setPage(next);
    scroll.current?.scrollTo({ left: 0, top: 0 });
  }

  return <div className="work-preview-pdf">
    {pdf && <div className="work-pdf-controls">
      <div role="group" aria-label="Điều hướng trang">
        <button className="icon-button" type="button" aria-label="Trang trước" title="Trang trước"
          disabled={page <= 1} onClick={() => changePage(page - 1)}><ChevronLeft size={18} /></button>
        <output aria-live="polite">{page} / {pdf.numPages}</output>
        <button className="icon-button" type="button" aria-label="Trang sau" title="Trang sau"
          disabled={page >= pdf.numPages} onClick={() => changePage(page + 1)}><ChevronRight size={18} /></button>
      </div>
      <div role="group" aria-label="Thu phóng">
        <button className="icon-button" type="button" aria-label="Thu nhỏ" title="Thu nhỏ"
          disabled={zoom <= 1} onClick={() => setZoom(zoom - .5)}><ZoomOut size={18} /></button>
        <button className="icon-button" type="button" aria-label="Phóng to" title="Phóng to"
          disabled={zoom >= 2} onClick={() => setZoom(zoom + .5)}><ZoomIn size={18} /></button>
      </div>
    </div>}
    <div className="work-preview-scroll" ref={scroll}>
      {(!pdf || pageFailed) && <PreviewMessage failed={loadFailed || pageFailed} />}
      <div className="work-pdf-page" ref={output} />
    </div>
  </div>;
}

export default function WorkFilePreview({ kind, name, url }: { kind: WorkPreviewKind; name: string; url: string }) {
  if (kind === "pdf") return <PdfPreview url={url} />;
  if (kind === "word") return <WordPreview name={name} url={url} />;
  if (kind === "spreadsheet") return <WorkSpreadsheetPreview url={url} />;
  if (kind === "slides") return <WorkSlidesPreview url={url} />;
  return <ImagePreview name={name} url={url} />;
}
