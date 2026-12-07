"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { previewOfficeArchive } from "../lib/office-preview-archive";
import { useVisibleWorkPages } from "./work-preview-pages";

type DeckFiles = Record<string, Uint8Array>;
type Deck = { files: DeckFiles; paths: string[]; width: number; height: number };
type Placement = { left: number; top: number; width: number; height: number };
type SlideContent = { text: string[]; title: boolean; box?: Placement } |
  { bytes: Uint8Array; type: string; alt: string; box?: Placement };
const relationshipNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const decoder = new TextDecoder();
const elements = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS("*", name));

function readXml(files: DeckFiles, path: string) {
  if (!files[path]) return;
  const content = decoder.decode(files[path]);
  if (/<!DOCTYPE/i.test(content)) return;
  const doc = new DOMParser().parseFromString(content, "application/xml");
  return doc.querySelector("parsererror") ? undefined : doc;
}

function internalPath(from: string, target: string) {
  if (!target || /[:\\\u0000-\u001f]/.test(target)) return;
  const resolved = target.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") {
      if (!resolved.length) return;
      resolved.pop();
    } else if (part && part !== ".") resolved.push(part);
  }
  const path = resolved.join("/");
  return path.startsWith("ppt/") ? path : undefined;
}

function relationships(files: DeckFiles, path: string) {
  const slash = path.lastIndexOf("/");
  const doc = readXml(files, `${path.slice(0, slash + 1)}_rels/${path.slice(slash + 1)}.rels`);
  const map = new Map<string, string>();
  if (!doc) return map;
  for (const link of elements(doc, "Relationship")) {
    const id = link.getAttribute("Id");
    const target = internalPath(path, link.getAttribute("Target") ?? "");
    if (id && target && link.getAttribute("TargetMode")?.toLowerCase() !== "external") map.set(id, target);
  }
  return map;
}

function openDeck(bytes: ArrayBuffer): Deck {
  const files = previewOfficeArchive(new Uint8Array(bytes), path => path.startsWith("ppt/") && /\.(?:xml|rels|png|jpe?g|webp|gif)$/i.test(path));
  const main = "ppt/presentation.xml";
  const presentation = readXml(files, main);
  if (!presentation) throw new Error("Không đọc được tệp PowerPoint.");
  const links = relationships(files, main);
  const paths = elements(presentation, "sldId").flatMap(slide => {
    const path = links.get(slide.getAttributeNS(relationshipNs, "id") ?? slide.getAttribute("r:id") ?? "");
    return path?.startsWith("ppt/slides/") && files[path] ? [path] : [];
  });
  if (!paths.length) throw new Error("Tệp PowerPoint không có trang chiếu để xem.");
  const size = elements(presentation, "sldSz")[0];
  const width = Number(size?.getAttribute("cx"));
  const height = Number(size?.getAttribute("cy"));
  return { files, paths, width: width > 0 ? width : 12192000, height: height > 0 ? height : 6858000 };
}

function placement(node: Element, deck: Deck): Placement | undefined {
  const transform = elements(node, "xfrm")[0];
  const offset = transform && elements(transform, "off")[0];
  const extent = transform && elements(transform, "ext")[0];
  if (!offset || !extent) return;
  const width = Number(extent.getAttribute("cx")) * 100 / deck.width;
  const height = Number(extent.getAttribute("cy")) * 100 / deck.height;
  const left = Number(offset.getAttribute("x")) * 100 / deck.width;
  const top = Number(offset.getAttribute("y")) * 100 / deck.height;
  if ([width, height, left, top].every(Number.isFinite) && width > 0 && height > 0) return { width, height, left, top };
}

function slideContent(deck: Deck, index: number) {
  const path = deck.paths[index];
  const doc = readXml(deck.files, path);
  if (!doc) return [];
  const links = relationships(deck.files, path);
  const contents: SlideContent[] = [];
  for (const shape of Array.from(doc.getElementsByTagName("*")).filter(node => ["sp", "pic", "graphicFrame"].includes(node.localName))) {
    const box = placement(shape, deck);
    if (shape.localName === "pic") {
      const blip = elements(shape, "blip")[0];
      const id = blip?.getAttributeNS(relationshipNs, "embed") ?? blip?.getAttribute("r:embed");
      const path = id && links.get(id);
      if (!path?.startsWith("ppt/media/")) continue;
      const type = path.toLowerCase().endsWith(".png") ? "image/png" : /\.jpe?g$/i.test(path) ? "image/jpeg"
        : /\.(?:gif|webp)$/i.test(path) ? `image/${path.split(".").at(-1)!.toLowerCase()}` : undefined;
      if (type && deck.files[path]) contents.push({ bytes: deck.files[path], type, box,
        alt: elements(shape, "cNvPr")[0]?.getAttribute("descr") || "Ảnh trong trang chiếu" });
      continue;
    }
    const text = elements(shape, "p").map(paragraph => elements(paragraph, "t").map(run => run.textContent).join("").trim()).filter(Boolean);
    if (!text.length) continue;
    const placeholder = elements(shape, "ph")[0]?.getAttribute("type");
    contents.push({ text, title: placeholder === "title" || placeholder === "ctrTitle", box });
  }
  return contents;
}

function SlidePicture({ bytes, type, alt }: Extract<SlideContent, { bytes: Uint8Array }>) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const object = URL.createObjectURL(new Blob([bytes.slice().buffer], { type }));
    setSrc(object);
    return () => URL.revokeObjectURL(object);
  }, [bytes, type]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt} /> : null;
}

export function WorkSlidesPreview({ url }: { url: string }) {
  const [deck, setDeck] = useState<Deck>();
  const [error, setError] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const visible = useVisibleWorkPages(scroll, deck?.paths.length ?? 0);
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error("Không tải được tệp PowerPoint.");
      const bytes = await response.arrayBuffer();
      if (!abort.signal.aborted) setDeck(openDeck(bytes));
    }).catch(problem => { if (!abort.signal.aborted) setError(problem instanceof Error ? problem.message : "Không đọc được tệp PowerPoint."); });
    return () => abort.abort();
  }, [url]);
  if (!deck) return <p className="work-preview-message" role={error ? "alert" : "status"}>{error || "Đang mở trang chiếu…"}</p>;
  return <section className="work-office-preview" aria-label="Xem PowerPoint">
    <div className="work-office-toolbar"><span>{deck.paths.length} trang chiếu</span></div>
    <div className="work-preview-scroll work-slide-pages" ref={scroll} tabIndex={0} aria-label="Các trang chiếu PowerPoint">
      {deck.paths.map((path, index) => <SlidePage key={path + index} deck={deck} index={index} visible={visible.has(index + 1)} />)}
    </div>
  </section>;
}

function SlidePage({ deck, index, visible }: { deck: Deck; index: number; visible: boolean }) {
  const content = useMemo(() => visible ? slideContent(deck, index) : [], [deck, index, visible]);
  const positioned = content.length > 0 && content.every(item => !!item.box);
  return <article className="work-slide" data-work-page={index + 1} aria-label={`Trang chiếu ${index + 1}`}
    data-positioned={positioned || undefined} style={{ aspectRatio: `${deck.width} / ${deck.height}` }}>
    {content.map((item, order) => {
      const box = positioned ? item.box : undefined;
      const style = box ? { left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, minHeight: `${box.height}%` } : undefined;
      return <div className="work-slide-content" style={style} key={order}>
        {"bytes" in item ? <SlidePicture {...item} /> : item.text.map((text, line) => item.title && line === 0
          ? <h3 key={line}>{text}</h3> : <p key={line}>{text}</p>)}
      </div>;
    })}
    {visible && !content.length && <p className="work-preview-message">Trang chiếu này không có nội dung xem trước</p>}
  </article>;
}
