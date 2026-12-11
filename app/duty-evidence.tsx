"use client";

import { Camera, ImagePlus, Image as ImageIcon, Link2, Minus, Plus, X, ZoomIn } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { isEventRoundQuantity, isPointAmount } from "../lib/activity";
import { dutyCheckInGraceMinutes, type DutyEvidenceView, type EvidenceAssignment } from "../lib/duty-evidence";
import { eventEvidenceLinkLimit, type EventEvidenceView } from "../lib/event-evidence";
import { parseScoreInput } from "../lib/score-format";
import { preparePhoto } from "./prepare-photo";
import { Badge, Button, Field } from "./ui";
import { displayMessage } from "../lib/display-message";
import { EventRoundField } from "./event-round-field";
import { ScoreInput } from "./score-input";

const statusLabels = {
  attached: { badge: "neutral", label: "Ảnh đính kèm" },
  pending: { badge: "pending", label: "Chờ duyệt" },
  approved: { badge: "attending", label: "Đã duyệt" },
  rejected: { badge: "absent", label: "Từ chối" },
};
const evidenceTime = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});
const evidenceClock = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});

export function EvidenceSubmittedTime({ submittedAt, clockOnly = false, first = false }: {
  submittedAt: number; clockOnly?: boolean; first?: boolean;
}) {
  const date = new Date(submittedAt);
  if (!Number.isFinite(date.getTime())) return null;
  return <time className="evidence-submitted-time" dateTime={date.toISOString()}
    title={clockOnly ? evidenceTime.format(date) : undefined}>
    {first ? "Gửi lần đầu lúc" : "Gửi lúc"} {(clockOnly ? evidenceClock : evidenceTime).format(date)}
  </time>;
}

type EvidenceView = EventEvidenceView & Pick<DutyEvidenceView, "firstSubmittedAt">;

async function evidenceRequest(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  const data = await response.json() as EvidenceView & { error?: string };
  if (!response.ok) throw new Error(data.error || "Chưa tải được minh chứng");
  return data;
}

function EvidencePhotoView({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const title = useId();
  const [zoom, setZoom] = useState(100);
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
  }, [zoom]);

  return <dialog ref={dialog} className="duty-photo-view" aria-labelledby={title}
    onClose={event => { if (!event.currentTarget.open) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    <div className="duty-photo-view-heading">
      <h2 id={title}>Ảnh minh chứng</h2>
      {!unavailable && <div className="duty-photo-view-tools" role="group" aria-label="Thu phóng ảnh">
        <Button variant="secondary" aria-label="Thu nhỏ" disabled={zoom === 100} onClick={() => setZoom(zoom - 50)}>
          <Minus size={18} aria-hidden="true" />
        </Button>
        <output aria-live="polite">{zoom}%</output>
        <Button variant="secondary" aria-label="Phóng to" disabled={zoom === 300} onClick={() => setZoom(zoom + 50)}>
          <Plus size={18} aria-hidden="true" />
        </Button>
      </div>}
      <button type="button" className="btn secondary duty-photo-view-close" aria-label="Đóng" autoFocus
        onClick={() => dialog.current?.close()}>
        <X size={19} aria-hidden="true" />
      </button>
    </div>
    {unavailable ? <p className="duty-photo-view-error" role="status">Ảnh không còn khả dụng</p> :
      <div ref={viewport} className="duty-photo-view-area" role="region" aria-label="Vùng xem ảnh" tabIndex={0}>
        <div className="duty-photo-view-frame" style={{ width: `${zoom}%`, height: `${zoom}%` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} onError={() => setUnavailable(true)} />
        </div>
      </div>}
  </dialog>;
}

function EvidencePhoto({ src, alt, onLoad, onError }: { src: string; alt: string; onLoad: () => void; onError: () => void }) {
  const [viewing, setViewing] = useState(false);
  return <>
    <button type="button" className="duty-photo-trigger" aria-haspopup="dialog" aria-label="Phóng to ảnh minh chứng"
      onClick={() => setViewing(true)}>
      {/* The authenticated photo and local draft must bypass image optimization. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="duty-evidence-photo" src={src} alt={alt} onLoad={onLoad} onError={onError} />
      <span className="duty-photo-zoom-hint" aria-hidden="true"><ZoomIn size={15} /></span>
    </button>
    {viewing && <EvidencePhotoView src={src} alt={alt} onClose={() => setViewing(false)} />}
  </>;
}

export default function DutyEvidenceAction({ target, canSend, isAdmin, label, variant = "secondary", defaultExpanded = false, inline = false, onSaved }: {
  target: EvidenceAssignment;
  canSend: boolean;
  isAdmin: boolean;
  label?: string;
  variant?: "primary" | "secondary";
  defaultExpanded?: boolean;
  inline?: boolean;
  onSaved?: () => void;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const id = useId();
  const endpoint = "/api/duty-evidence?" + new URLSearchParams(target).toString();
  if (isAdmin && inline) return <EvidencePanel key={endpoint} endpoint={endpoint} inlineDuty onSaved={onSaved} />;
  return (
    <div className="duty-evidence">
      <button
        type="button"
        className={`btn ${variant}`}
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        onClick={() => setExpanded(value => !value)}
      >
        <ImageIcon size={16} aria-hidden="true" />
        {label ?? (canSend && !isAdmin ? "Gửi minh chứng" : "Xem minh chứng")}
      </button>
      {expanded && <EvidencePanel key={endpoint} id={id} endpoint={endpoint} onSaved={onSaved} />}
    </div>
  );
}

export function EvidencePanel({ id, endpoint, event = false, showRoundPoints = true, inlineDuty = false, onSaved, onReviewSaved }: {
  id?: string;
  endpoint: string;
  event?: boolean;
  showRoundPoints?: boolean;
  inlineDuty?: boolean;
  onSaved?: () => void;
  onReviewSaved?: (status: "approved" | "rejected") => void;
}) {
  const [data, setData] = useState<EvidenceView | null>(null);
  const [draft, setDraft] = useState<{ photo: Blob; url: string } | null>(null);
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [contribution, setContribution] = useState("");
  const [roundQuantity, setRoundQuantity] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [loadedPhotoId, setLoadedPhotoId] = useState<string>();
  const camera = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const loadSignal = useRef<AbortSignal | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadSignal.current = controller.signal;
    evidenceRequest(endpoint, { signal: controller.signal }).then(setData).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Chưa tải được minh chứng");
    });
    return () => controller.abort();
  }, [endpoint]);

  const preview = draft?.url;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const expiresAt = data && !data.expired && (event || data.canUpload || data.evidence) ? data.expiresAt : null;
  const stopsUploadAt = data?.canUpload ? data.uploadExpiresAt ?? data.expiresAt : null;
  useEffect(() => {
    if (expiresAt === null) return;
    let timer: number;
    const nextExpiry = Math.min(expiresAt, stopsUploadAt ?? expiresAt);
    const expire = () => {
      const now = Date.now();
      const remaining = nextExpiry - now;
      if (remaining > 0) {
        timer = window.setTimeout(expire, Math.min(remaining, 2_147_000_000));
        return;
      }
      setDraft(null);
      setLinkDraft(null);
      setData(current => {
        if (!current) return current;
        if (now >= current.expiresAt) return { ...current, evidence: null, expired: true, canUpload: false, canReview: false };
        return { ...current, canUpload: false };
      });
    };
    timer = window.setTimeout(expire, Math.max(0, Math.min(nextExpiry - Date.now(), 2_147_000_000)));
    return () => window.clearTimeout(timer);
  }, [expiresAt, stopsUploadAt]);

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const signal = loadSignal.current;
    setBusy(true);
    setDraft(null);
    setLinkDraft(null);
    setMessage("");
    setError("");
    try {
      const photo = await preparePhoto(file);
      if (!signal?.aborted && stopsUploadAt !== null && Date.now() < stopsUploadAt) setDraft({ photo, url: URL.createObjectURL(photo) });
    } catch (reason) {
      setError(reason instanceof DOMException ? "Không đọc được ảnh, hãy thử ảnh JPG hoặc PNG" :
        reason instanceof Error ? reason.message : "Không đọc được ảnh");
    } finally {
      setBusy(false);
    }
  }

  async function save(url: string, options: RequestInit, success: string, reviewed?: "approved" | "rejected") {
    const signal = loadSignal.current ?? undefined;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setData(await evidenceRequest(url, { ...options, signal }));
      setDraft(null);
      setLinkDraft(null);
      setNote("");
      setPhotoFailed(false);
      setMessage(success);
      onSaved?.();
      if (reviewed) onReviewSaved?.(reviewed);
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "Chưa lưu được minh chứng");
    } finally {
      setBusy(false);
    }
  }

  const replacement = data?.evidence ? "&replace=" + encodeURIComponent(data.evidence.id) : "";
  function upload() {
    if (!draft || busy) return;
    void save(endpoint + replacement, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: draft.photo }, "Đã gửi ảnh cho BĐH");
  }

  function uploadLink() {
    if (!linkDraft?.trim() || busy) return;
    void save(endpoint + replacement, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ linkUrl: linkDraft.trim() }) }, "Đã gửi link cho BĐH");
  }

  function review(status: "approved" | "rejected") {
    if (!data?.evidence || busy) return;
    void save(endpoint, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: data.evidence.id, status, note,
        contributionPoints: status === "approved" && data.requiresContributionPoints ? parseScoreInput(contribution) : undefined,
        quantity: status === "approved" && data.recordedRounds !== undefined ? Number(roundQuantity) : undefined,
        previousQuantity: data.recordedRounds }),
    }, status === "approved" ? (event ? "Đã duyệt minh chứng và ghi điểm sự kiện" : "Đã duyệt minh chứng") : "Đã từ chối minh chứng", status);
  }

  const evidence = data?.evidence;
  const status = evidence && !(evidence.status === "pending" && data.expired) ? statusLabels[evidence.status] : null;
  const firstSubmittedAt = event ? undefined : data?.firstSubmittedAt;
  const submittedAt = event && !status ? undefined : firstSubmittedAt ?? evidence?.submittedAt;
  const linkUrl = data && !data.expired && !draft ? evidence?.linkUrl : undefined;
  const photoUrl = data && !data.expired
    ? draft?.url ?? (evidence && !evidence.linkUrl && !photoFailed ? endpoint + "&photo=" + encodeURIComponent(evidence.id) : null)
    : null;
  const evidenceType = linkUrl ? "link" : "ảnh";
  const canReview = data?.canReview && (linkUrl || (photoUrl && !draft && !photoFailed && loadedPhotoId === evidence?.id));
  if (inlineDuty && (!evidence || data?.expired) && submittedAt === undefined && !error) return null;
  const metadata = (submittedAt !== undefined || status) && <div className="duty-evidence-meta">
    {evidence && status && (!inlineDuty || !data?.expired) &&
      <Badge status={status.badge}>{evidence.status === "attached" && evidence.linkUrl ? "Link đính kèm" : status.label}</Badge>}
    {submittedAt !== undefined && <EvidenceSubmittedTime submittedAt={submittedAt}
      first={firstSubmittedAt !== undefined && firstSubmittedAt !== evidence?.submittedAt} clockOnly={inlineDuty && !data?.expired} />}
  </div>;
  const reviewNote = evidence && status && evidence.reviewNote && <p className="duty-evidence-note">{evidence.reviewNote}</p>;
  const photo = photoUrl && (
    <EvidencePhoto
      key={photoUrl}
      src={photoUrl}
      alt={draft ? "Ảnh sẽ gửi" : event ? "Ảnh minh chứng sự kiện" : "Ảnh minh chứng kíp trực"}
      onLoad={() => { if (!draft) setLoadedPhotoId(evidence?.id); }}
      onError={() => !draft && setPhotoFailed(true)}
    />
  );
  return (
    <div id={id} className={inlineDuty ? "duty-evidence-panel duty-evidence-inline" : "duty-evidence-panel"}>
      {!inlineDuty && !data && !error && <p className="hint" role="status">Đang tải minh chứng…</p>}
      {!inlineDuty && data?.expired && <p className="hint">{event ? "Minh chứng của sự kiện đã hết hạn lưu" : "Ảnh minh chứng của kíp này đã hết hạn lưu"}</p>}
      {!inlineDuty && data && !data.expired && !evidence && <p className="hint">
        {event && Date.now() >= data.uploadExpiresAt ? "Đã hết hạn gửi minh chứng" : "Chưa gửi minh chứng"}
      </p>}
      {inlineDuty ? <>{(photo || metadata) && <div className="duty-evidence-inline-preview">{photo}{metadata}</div>}{!data?.expired && reviewNote}</>
        : <>{metadata}{reviewNote}{photo}</>}
      {linkUrl && <div className="event-proof-link">
        <a href={linkUrl} target="_blank" rel="noopener noreferrer">
          <Link2 size={16} aria-hidden="true" /> Mở link minh chứng
        </a>
        <span>{linkUrl}</span>
      </div>}
      {!draft && evidence && !data.expired && !evidence.linkUrl && photoFailed &&
        <p className="hint">{inlineDuty ? "Ảnh không còn khả dụng" : "Ảnh không còn khả dụng, mở lại minh chứng để kiểm tra"}</p>}
      {data?.canUpload && (
        <>
          <p className="hint">{event ? `Gửi một ảnh hoặc một link trước ${evidenceTime.format(data.uploadExpiresAt)} (giờ Việt Nam)`
            : `Gửi ảnh trong ${dutyCheckInGraceMinutes} phút đầu kíp để được tính đúng giờ. Ảnh được lưu đến 00:00 thứ Hai`}</p>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={choosePhoto} />
          <input ref={filePicker} type="file" accept="image/*" hidden onChange={choosePhoto} />
          <div className="duty-evidence-actions">
            <Button variant="secondary" disabled={busy} onClick={() => camera.current?.click()}>
              <Camera size={16} aria-hidden="true" /> Chụp ảnh
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => filePicker.current?.click()}>
              <ImagePlus size={16} aria-hidden="true" /> Chọn ảnh
            </Button>
            {event && linkDraft === null && <Button variant="secondary" disabled={busy} onClick={() => {
              setDraft(null);
              setLinkDraft("");
              setMessage("");
              setError("");
            }}>
              <Link2 size={16} aria-hidden="true" /> Thêm link
            </Button>}
            {draft && <Button disabled={busy} onClick={upload}>Gửi ảnh</Button>}
          </div>
          {linkDraft !== null && <form className="event-proof-form" onSubmit={formEvent => {
            formEvent.preventDefault();
            uploadLink();
          }}>
            <Field label="Link minh chứng">
              <input type="url" value={linkDraft} onChange={e => setLinkDraft(e.target.value)}
                required maxLength={eventEvidenceLinkLimit} placeholder="https://" disabled={busy} />
            </Field>
            <div className="duty-evidence-actions">
              <Button type="submit" disabled={busy || !linkDraft.trim()}>Gửi link</Button>
              <Button variant="secondary" disabled={busy} onClick={() => { setLinkDraft(null); setError(""); }}>Quay lại</Button>
            </div>
          </form>}
        </>
      )}
      {canReview && data && (
        <>
          {data.requiresContributionPoints && <Field label="Điểm đóng góp">
            <ScoreInput value={contribution} onChange={event => setContribution(event.currentTarget.value)} />
          </Field>}
          {data.recordedRounds !== undefined &&
            <EventRoundField value={roundQuantity} onChange={setRoundQuantity} pointsPerRound={showRoundPoints ? data.pointsPerRound : undefined} />}
          <Field label={event ? "Ghi chú duyệt (không bắt buộc)" : "Ghi chú duyệt"}>
            <textarea rows={2} maxLength={500} value={note} onChange={change => setNote(change.target.value)}
              placeholder={event ? undefined : "Nhập lý do nếu từ chối"} />
          </Field>
          <div className="duty-evidence-actions">
            <Button disabled={busy || (data.requiresContributionPoints && !isPointAmount(parseScoreInput(contribution))) ||
              (data.recordedRounds !== undefined && (!roundQuantity || !isEventRoundQuantity(Number(roundQuantity))))}
              onClick={() => review("approved")}>
              {data.recordedRounds !== undefined ? `Duyệt ${evidenceType} và lưu số lượt` : event ? `Duyệt ${evidenceType} và tính điểm` : "Duyệt ảnh"}
            </Button>
            <Button variant="danger" disabled={busy || (!event && !note.trim())} onClick={() => review("rejected")}>Từ chối {evidenceType}</Button>
          </div>
        </>
      )}
      {busy && <p className="hint" role="status">{event ? "Đang xử lý minh chứng…" : "Đang xử lý ảnh…"}</p>}
      {message && <p className="hint" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{displayMessage(error)}</p>}
    </div>
  );
}
