export type WorkFile = { id: string; name: string; type: string; bytes: number };

export const workFileLimit = 5;
export const workFileBytes = 8 * 1024 * 1024;
export const workUploadBytes = 24 * 1024 * 1024;
export const workImageAccept = "image/jpeg,image/png,image/webp,image/gif";
export const workFileKey = (id: string) => `club-work/${id}`;

export type WorkPreviewKind = "pdf" | "word" | "image" | "spreadsheet" | "slides";

export function workFilePreviewKind(file: Pick<WorkFile, "type">): WorkPreviewKind | undefined {
  if (file.type === "application/pdf") return "pdf";
  if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "word";
  if (file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "spreadsheet";
  if (file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation") return "slides";
  if (workImageAccept.split(",").includes(file.type)) return "image";
}

export function canServeWorkFileInline(file: WorkFile) {
  const kind = workFilePreviewKind(file);
  return kind === "pdf" || kind === "image";
}

export function workFileUrl(id: string, context: { assignment: string; member?: string; submission?: string } |
  { form: string; attempt?: string; assignment?: string } | { template: string } |
  { dutyRecap: string; month: string; member: string }) {
  const query = new URLSearchParams({ id });
  for (const [key, value] of Object.entries(context)) if (value) query.set(key, value);
  return `/api/work-file?${query}`;
}
