"use client";

import { Minus, Plus, RotateCcw, RotateCw, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "./ui";

export default function DutyPhotoView({ src, alt, title, rotatable = false, onClose }: {
  src: string; alt: string; title: string; rotatable?: boolean; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [unavailable, setUnavailable] = useState(false);

  useLayoutEffect(() => {
    const viewer = dialog.current;
    viewer?.showModal();
    return () => { if (viewer?.open) viewer.close(); };
  }, []);

  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area) return;
    area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
    area.scrollTop = (area.scrollHeight - area.clientHeight) / 2;
  }, [zoom, rotation]);

  return <dialog ref={dialog} className="duty-photo-view" aria-labelledby={titleId}
    onClose={event => { if (!event.currentTarget.open) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    <div className="duty-photo-view-heading">
      <h2 id={titleId}>{title}</h2>
      {!unavailable && <div className="duty-photo-view-tools" role="group" aria-label="Điều khiển ảnh">
        {rotatable && <div className="duty-photo-view-tool-group" role="group" aria-label="Xoay ảnh">
          <Button variant="secondary" className="duty-photo-rotate" aria-label="Xoay trái 90 độ"
            onClick={() => setRotation(angle => (angle + 270) % 360)}>
            <RotateCcw size={18} aria-hidden="true" /> Xoay trái
          </Button>
          <Button variant="secondary" className="duty-photo-rotate" aria-label="Xoay phải 90 độ"
            onClick={() => setRotation(angle => (angle + 90) % 360)}>
            <RotateCw size={18} aria-hidden="true" /> Xoay phải
          </Button>
        </div>}
        <div className="duty-photo-view-tool-group" role="group" aria-label="Thu phóng ảnh">
          <Button variant="secondary" aria-label="Thu nhỏ" disabled={zoom === 100} onClick={() => setZoom(zoom - 50)}>
            <Minus size={18} aria-hidden="true" />
          </Button>
          <output aria-live="polite">{zoom}%</output>
          <Button variant="secondary" aria-label="Phóng to" disabled={zoom === 300} onClick={() => setZoom(zoom + 50)}>
            <Plus size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>}
      <button type="button" className="btn secondary duty-photo-view-close" aria-label="Đóng" autoFocus
        onClick={() => dialog.current?.close()}>
        <X size={19} aria-hidden="true" />
      </button>
    </div>
    {unavailable ? <p className="duty-photo-view-error" role="status">Ảnh không còn khả dụng</p> :
      <div ref={viewport} className="duty-photo-view-area" role="region" aria-label="Vùng xem ảnh" tabIndex={0}>
        <div className="duty-photo-view-frame" data-sideways={rotation % 180 !== 0} style={{ width: `${zoom}%`, height: `${zoom}%` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} onError={() => setUnavailable(true)}
            style={{ transform: `translate(-50%, -50%) rotate(${rotation}deg)` }} />
        </div>
      </div>}
  </dialog>;
}
