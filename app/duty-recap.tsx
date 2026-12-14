"use client";

import { NotebookPen, Trash2, ZoomIn } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import type { Assignment, Schedule } from "../lib/club";
import { dutyRecapDeadline, dutyRecapLimit, dutyRecapOpen, dutyShiftStart, type DutyRecapShift } from "../lib/duty-evidence";
import { workFileLimit, workFileUrl, workImageAccept, type WorkFile } from "../lib/work-files";
import DutyPhotoView from "./duty-photo-view";
import { Button, Dialog, Field, FormFooter } from "./ui";
import { selectedWorkFiles } from "./work-file-fields";

export type SaveDutyRecap = (data: {
  month: string; shiftId: string; text: string; expected: string | null; keepImageIds: string[];
}, onError: (message: string) => void, files: File[]) => Promise<boolean>;
export const DutyRecapSchedules = createContext<readonly Schedule[] | null>(null);

const recapTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hour12: false,
});

export function DutyRecapTimestamps({ recap }: { recap: NonNullable<Assignment["recap"]> }) {
  return <div className="duty-recap-timestamps">
    {recap.submittedAt && <time dateTime={recap.submittedAt}>
      Gửi recap lúc {recapTime.format(new Date(recap.submittedAt))}
    </time>}
    {recap.updatedAt !== recap.submittedAt && <time dateTime={recap.updatedAt}>
      Cập nhật recap lúc {recapTime.format(new Date(recap.updatedAt))}
    </time>}
  </div>;
}

function RecapImages({ images, target, onRemove, busy }: {
  images?: WorkFile[]; target: { dutyRecap: string; month: string; member: string };
  onRemove?: (id: string) => void; busy?: boolean;
}) {
  const [preview, setPreview] = useState<{ src: string; name: string }>();
  if (!images?.length) return null;
  return <>
    <ul className="duty-recap-images" aria-label="Ảnh recap">
      {images.map(image => {
        const src = workFileUrl(image.id, target);
        return <li key={image.id}>
          <button type="button" className="duty-photo-trigger" title={image.name} aria-label={`Xem ảnh ${image.name}`}
            aria-haspopup="dialog" onClick={() => setPreview({ src, name: image.name })}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={image.name} loading="lazy" />
            <span className="duty-photo-zoom-hint" aria-hidden="true"><ZoomIn size={15} /></span>
          </button>
          {onRemove && <Button variant="secondary" aria-label={`Bỏ ảnh ${image.name}`}
            disabled={busy} onClick={() => onRemove(image.id)}>
            <Trash2 size={15} aria-hidden="true" /> Bỏ ảnh
          </Button>}
        </li>;
      })}
    </ul>
    {preview && <DutyPhotoView src={preview.src} alt={preview.name} title="Ảnh recap" rotatable
      onClose={() => setPreview(undefined)} />}
  </>;
}

export default function DutyRecap({ month, shift, recap: initialRecap, memberId, save, description }: {
  month: string; shift: DutyRecapShift; recap?: Assignment["recap"]; memberId: string; save?: SaveDutyRecap; description?: string;
}) {
  const schedules = useContext(DutyRecapSchedules);
  const recap = schedules
    ? schedules.find(schedule => schedule.month === month)?.shifts.find(item => item.id === shift.id)?.assignments
      .find(assignment => assignment.memberId === memberId)?.recap
    : initialRecap;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [images, setImages] = useState<WorkFile[]>([]);
  const [expected, setExpected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const startsAt = dutyShiftStart(shift);
  const deadline = dutyRecapDeadline(shift);
  const canWrite = !!save && !shift.cancelled;
  const edit = canWrite && dutyRecapOpen(shift, now) ? save : undefined;
  const target = { dutyRecap: shift.id, month, member: memberId };
  useEffect(() => {
    if (!canWrite) return;
    const timestamp = now.getTime();
    const boundary = timestamp < startsAt ? startsAt : deadline;
    const refresh = () => setNow(new Date());
    const timer = timestamp < boundary
      ? window.setTimeout(refresh, Math.min(boundary - timestamp, 2_147_483_647))
      : undefined;
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [canWrite, deadline, now, startsAt]);
  if (!edit && !recap && !open) return null;
  return <>
    {recap && <div className="duty-recap-inline">
      <strong>Recap</strong>
      <DutyRecapTimestamps recap={recap} />
      <p className="duty-recap-text">{recap.text}</p>
      <RecapImages images={recap.images} target={target} />
    </div>}
    {edit && <Button variant="secondary" onClick={() => {
      setNow(new Date());
      setDraft(recap?.text ?? "");
      setImages(recap?.images ?? []);
      setExpected(recap?.updatedAt ?? null);
      setError("");
      setOpen(true);
    }}>
      <NotebookPen size={16} aria-hidden="true" /> {recap ? "Sửa recap" : "Viết recap"}
    </Button>}
    {open && <Dialog title="Recap kíp trực" description={description} wide portal focusDialog={!edit}
      className="duty-recap-dialog" onClose={() => setOpen(false)} busy={busy}>
      {recap && <DutyRecapTimestamps recap={recap} />}
      {edit ? <form className="duty-recap-form" onSubmit={async event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        try {
          const files = selectedWorkFiles(fields, "file", images.length);
          if ((files.length || images.length) && !draft.trim()) throw new Error("Nhập nội dung recap để lưu ảnh.");
          const keepImageIds = images.map(image => image.id);
          if (await edit({ month, shiftId: shift.id, text: draft, expected, keepImageIds }, setError, files)) setOpen(false);
        } catch (error) {
          setError(error instanceof Error ? error.message : "Chưa lưu được recap.");
        } finally {
          setBusy(false);
        }
      }}>
        <Field label="Hôm nay bạn đã làm và hỗ trợ những gì?">
          <textarea rows={8} maxLength={dutyRecapLimit} value={draft} disabled={busy}
            placeholder="Ghi ngắn gọn công việc đã làm và việc cần bàn giao"
            onChange={event => setDraft(event.currentTarget.value)} />
        </Field>
        <RecapImages images={images} target={target} busy={busy}
          onRemove={id => setImages(current => current.filter(image => image.id !== id))} />
        <Field label="Thêm ảnh" hint={`JPG, PNG, GIF hoặc WebP · Tối đa ${workFileLimit} ảnh, 8 MB mỗi ảnh`}>
          <input type="file" name="file" multiple accept={workImageAccept} disabled={busy} />
        </Field>
        <div className="duty-recap-meta">
          <div>
            <p>Recap hiển thị cho bạn và BĐH</p>
            <p>Hạn viết và sửa recap <time dateTime={new Date(deadline).toISOString()}>{recapTime.format(deadline)}</time></p>
          </div>
          <span>{draft.length}/{dutyRecapLimit}</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <FormFooter label="Lưu recap" busy={busy} onCancel={() => setOpen(false)} />
      </form> : recap
        ? <><p className="duty-recap-text">{recap.text}</p><RecapImages images={recap.images} target={target} /></>
        : <p role="status">Đã hết thời gian viết recap cho kíp trực này</p>}
    </Dialog>}
  </>;
}
