import { unzipSync } from "fflate";

export function previewOfficeArchive(bytes: Uint8Array, include: (path: string) => boolean) {
  let expanded = 0;
  let entries = 0;
  return unzipSync(bytes, { filter: entry => {
    expanded += entry.originalSize;
    entries += 1;
    if (expanded > 36 * 1024 * 1024 || entries > 4096) throw new Error("Tệp quá lớn để xem trực tiếp.");
    return include(entry.name);
  } });
}
