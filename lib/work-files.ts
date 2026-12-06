export type WorkFile = { id: string; name: string; type: string; bytes: number };

export const workFileLimit = 5;
export const workFileBytes = 8 * 1024 * 1024;
export const workUploadBytes = 24 * 1024 * 1024;
export const workImageAccept = "image/jpeg,image/png,image/webp,image/gif";
export const workFileKey = (id: string) => `club-work/${id}`;

export function canPreviewWorkFile(file: WorkFile) {
  return file.type === "application/pdf" || workImageAccept.split(",").includes(file.type);
}

export function workFileUrl(id: string, context: { assignment: string; member?: string; submission?: string } |
  { form: string; attempt?: string; assignment?: string } | { template: string }) {
  const query = new URLSearchParams({ id });
  for (const [key, value] of Object.entries(context)) if (value) query.set(key, value);
  return `/api/work-file?${query}`;
}
