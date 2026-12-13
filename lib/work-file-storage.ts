import { bulletinDocumentName, bulletinDocumentType, validBulletinDocumentPrefix } from "./bulletin-media";
import { AuthError } from "./password";
import { privatePhotoHeaders, readBody } from "./photo-upload";
import { canServeWorkFileInline, workFileBytes, workFileKey, workFileLimit, workUploadBytes, type WorkFile } from "./work-files";

export async function workMultipart(request: Request) {
  const max = workUploadBytes + 512 * 1024;
  const type = request.headers.get("content-type") ?? "";
  if (type.split(";")[0].trim().toLowerCase() !== "multipart/form-data" || !request.body)
    throw new AuthError("Nội dung gửi lên không đúng định dạng.", 415);
  const length = Number(request.headers.get("content-length"));
  const tooLarge = "Tổng dung lượng tải lên vượt quá 24 MB.";
  if (length > max) throw new AuthError(tooLarge, 413);
  // HTTP frames requests with a declared length. Bound chunked uploads before parsing them.
  const source = length > 0 ? request : new Response(
    await readBody(request, "multipart/form-data", max, tooLarge), { headers: { "Content-Type": type } },
  );
  const form = await source.formData().catch(() => { throw new AuthError("Không đọc được tệp tải lên."); });
  let total = 0;
  for (const value of form.values()) if (typeof value !== "string") total += value.size;
  if (total > workUploadBytes) throw new AuthError("Tổng dung lượng tệp vượt quá 24 MB.", 413);
  return form;
}

function imageType(prefix: Uint8Array) {
  const ascii = new TextDecoder().decode(prefix);
  if (prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff) return "image/jpeg";
  if (prefix[0] === 0x89 && ascii.slice(1, 4) === "PNG") return "image/png";
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) return "image/gif";
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") return "image/webp";
}

export async function saveWorkFiles(bucket: R2Bucket, entries: readonly FormDataEntryValue[], pending: Set<string>, imagesOnly = false) {
  const files = entries.filter((entry): entry is File => typeof entry !== "string" && (!!entry.name || entry.size > 0));
  if (files.length > workFileLimit || pending.size + files.length > 30)
    throw new AuthError(`Mỗi lần tải tối đa ${workFileLimit} tệp.`);
  const result: WorkFile[] = [];
  for (const file of files) {
    if (!file.size || file.size > workFileBytes) throw new AuthError("Mỗi tệp phải có nội dung và không vượt quá 8 MB.", 413);
    const name = bulletinDocumentName(file.name);
    const bytes = await file.arrayBuffer();
    const prefix = new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength));
    const image = imageType(prefix);
    const document = !imagesOnly && bulletinDocumentType(name);
    const type = image || (document && validBulletinDocumentPrefix(prefix, document) ? document : undefined);
    if (!name || name.length > 200 || !type) throw new AuthError(imagesOnly
      ? "Chọn ảnh JPG, PNG, GIF hoặc WebP." : "Chọn ảnh, PDF, Word, Excel hoặc PowerPoint đúng định dạng.", 415);
    const id = crypto.randomUUID();
    const key = workFileKey(id);
    pending.add(key);
    try {
      await bucket.put(key, bytes, { httpMetadata: { contentType: type } });
    } catch (error) {
      console.error("work-file:put", error);
      throw new AuthError("Chưa lưu được tệp vào kho bài nộp. Vui lòng thử nộp lại.", 503);
    }
    result.push({ id, name, type, bytes: file.size });
  }
  return result;
}

export async function workFileResponse(bucket: R2Bucket, file: WorkFile, download = false, preview = false) {
  const object = await bucket.get(workFileKey(file.id));
  if (!object) throw new AuthError("Tệp không còn khả dụng.", 404);
  const name = encodeURIComponent(file.name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  const inline = !download && canServeWorkFileInline(file) && (preview || file.type.startsWith("image/"));
  return new Response(object.body, { headers: { ...privatePhotoHeaders, "Content-Type": file.type,
    "Content-Length": String(file.bytes), "Content-Disposition":
      `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
    "X-Content-Type-Options": "nosniff", "Content-Security-Policy": inline && file.type === "application/pdf"
      ? "default-src 'none'; frame-ancestors 'self'" : "default-src 'none'; sandbox" } });
}
