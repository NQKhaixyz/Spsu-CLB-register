"use client";

import { Download } from "lucide-react";
import { bulletinDocumentAccept } from "../lib/bulletin-media";
import { workFileBytes, workFileLimit, workImageAccept, workUploadBytes, type WorkFile } from "../lib/work-files";
import { Field } from "./ui";

export const workFileAccept = `${bulletinDocumentAccept},${workImageAccept}`;
export function selectedWorkFiles(fields: FormData, name = "file", retained = 0) {
  const files = fields.getAll(name).filter((file): file is File => file instanceof File && !!file.name);
  if (retained + files.length > workFileLimit) throw new Error(`Giữ hoặc chọn tối đa ${workFileLimit} tệp`);
  if (files.some(file => !file.size || file.size > workFileBytes) || files.reduce((n, file) => n + file.size, 0) > workUploadBytes)
    throw new Error("Mỗi tệp tối đa 8 MB, tổng tệp tải lên tối đa 24 MB");
  return files;
}

export function WorkFileField({ label, files = [], keepName = "keepFile" }: { label: string; files?: WorkFile[]; keepName?: string }) {
  return <div className="work-file-field">
    <Field label={label} hint="Hình ảnh, PDF, Word, Excel hoặc PowerPoint · Tối đa 5 tệp">
      <input type="file" name="file" multiple accept={workFileAccept} />
    </Field>
    {files.map(file => <label className="work-keep-file" key={file.id}>
      <input type="checkbox" name={keepName} value={file.id} defaultChecked /> Giữ {file.name}
    </label>)}
  </div>;
}

export function WorkFileLinks({ files, href }: { files?: WorkFile[]; href: (id: string) => string }) {
  return files?.map(file => <a key={file.id} className="assignment-work-link" href={href(file.id)} download={file.name}>
    <Download size={16} aria-hidden="true" /> {file.name}
  </a>);
}
