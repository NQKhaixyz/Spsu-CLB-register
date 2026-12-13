"use client";

import { Download, Eye, Trash2 } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { bulletinDocumentAccept } from "../lib/bulletin-media";
import { workFilePreviewKind, workFileBytes, workFileLimit, workImageAccept, workUploadBytes, type WorkFile, type WorkPreviewKind } from "../lib/work-files";
import { Button, Dialog, Field } from "./ui";

const WorkFilePreview = lazy(() => import("./work-file-preview"));

export const workFileAccept = `${bulletinDocumentAccept},${workImageAccept}`;
export function selectedWorkFiles(fields: FormData, name = "file", retained = 0) {
  const files = fields.getAll(name).filter((file): file is File => file instanceof File && !!file.name);
  if (retained + files.length > workFileLimit) throw new Error(`Giữ hoặc chọn tối đa ${workFileLimit} tệp`);
  if (files.some(file => !file.size || file.size > workFileBytes) || files.reduce((n, file) => n + file.size, 0) > workUploadBytes)
    throw new Error("Mỗi tệp tối đa 8 MB, tổng tệp tải lên tối đa 24 MB");
  return files;
}

export function WorkFileField({ label, files = [], keepName = "keepFile", removeButton = false }: {
  label: string; files?: WorkFile[]; keepName?: string; removeButton?: boolean;
}) {
  const [removed, setRemoved] = useState<string[]>([]);
  return <div className="work-file-field">
    <Field label={label} hint="Hình ảnh, PDF, Word, Excel hoặc PowerPoint · Tối đa 5 tệp">
      <input type="file" name="file" multiple accept={workFileAccept} />
    </Field>
    {removeButton ? files.filter(file => !removed.includes(file.id)).map(file => <div className="work-retained-file" key={file.id}>
      <input type="hidden" name={keepName} value={file.id} />
      <span>{file.name}</span>
      <Button variant="secondary" aria-label={`Bỏ tệp ${file.name}`}
        onClick={() => setRemoved(current => [...current, file.id])}>
        <Trash2 size={16} aria-hidden="true" /> Bỏ tệp
      </Button>
    </div>) : files.map(file => <label className="work-keep-file" key={file.id}>
      <input type="checkbox" name={keepName} value={file.id} defaultChecked />
      <span>Giữ {file.name}</span>
    </label>)}
  </div>;
}

export function WorkFileLinks({ files, href }: { files?: WorkFile[]; href: (id: string) => string }) {
  const [preview, setPreview] = useState<{ file: WorkFile; kind: WorkPreviewKind; url: string }>();
  return <>
    {files?.map(file => {
      const url = href(file.id);
      const kind = workFilePreviewKind(file);
      return <div className="work-file-links" key={file.id}>
        {kind ? <button type="button" className="assignment-work-link" aria-label={`Xem tệp ${file.name}`}
          onClick={() => setPreview({ file, kind, url })}>
          <Eye size={16} aria-hidden="true" /> <span>{file.name}</span>
        </button> : <span className="assignment-work-link">{file.name}</span>}
        <a className="btn secondary" href={url + "&download=1"} download={file.name} aria-label={`Tải xuống ${file.name}`}
          title="Tải xuống"><Download size={16} aria-hidden="true" /></a>
      </div>;
    })}
    {preview && <Dialog title={preview.file.name} className="work-preview-dialog" onClose={() => setPreview(undefined)} portal>
      <Suspense fallback={<p className="work-preview-message" role="status">Đang mở tệp…</p>}>
        <WorkFilePreview key={preview.file.id} kind={preview.kind} name={preview.file.name} url={preview.url} />
      </Suspense>
      <div className="work-preview-footer">
        <a className="btn secondary" href={preview.url + "&download=1"} download={preview.file.name}>
          <Download size={16} aria-hidden="true" /> Tải xuống
        </a>
      </div>
    </Dialog>}
  </>;
}
