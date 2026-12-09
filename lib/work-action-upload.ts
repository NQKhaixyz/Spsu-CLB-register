import type { Club, Member } from "./club";
import { canGradeAssignment } from "./club-assignments";
import { AuthError } from "./password";
import { saveWorkFiles, workMultipart } from "./work-file-storage";

const gradingUploads = new Set(["saveAssignmentGrade", "returnAssignmentGrade"]);
const assignmentUploads = new Set(["assignClubWork", "editClubAssignment", "publishAssignmentSolution", ...gradingUploads]);

export async function loadWorkspaceAction(request: Request, club: Club, actor: Member, bucket: R2Bucket | undefined, pending: Set<string>) {
  const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
  if (!multipart && Number(request.headers.get("content-length")) > 1_000_000) throw new AuthError("Dữ liệu quá lớn.", 413);
  const fields = multipart ? await workMultipart(request) : undefined;
  const payload = fields ? JSON.parse(String(fields.get("command"))) : await request.json();
  if (!payload || typeof payload.action !== "string" || (payload.data !== undefined &&
      (!payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)))) throw new AuthError("Thao tác không hợp lệ.");
  const action: string = payload.action;
  const data: Record<string, unknown> = payload.data ?? {};
  delete data.workFiles;
  delete data.workImages;
  if (fields) {
    const work = gradingUploads.has(action) ? club.clubAssignments?.find(item => item.id === data.id) : undefined;
    const grader = work && typeof data.memberId === "string" && canGradeAssignment(work, actor, data.memberId);
    if (!actor.active || (actor.role !== "admin" && !grader)) throw new AuthError("Bạn không có quyền đính kèm tài liệu ở đây.", 403);
    if (!bucket) throw new AuthError("Kho tệp chưa được kết nối.", 503);
    if (assignmentUploads.has(action)) data.workFiles = await saveWorkFiles(bucket, fields.getAll("file"), pending);
    else if ((action === "publishForm" || action === "updateForm" || action === "saveFormTemplate") && Array.isArray(data.questions)) {
      const images = [];
      for (const [index, question] of data.questions.entries()) {
        const files = fields.getAll(`image-${index}`);
        if (files.length > 1) throw new AuthError("Mỗi câu chỉ có một ảnh minh họa.");
        const [image] = await saveWorkFiles(bucket, files, pending, true);
        if (image && question && typeof question === "object") { question.imageId = image.id; images.push(image); }
      }
      data.workImages = images;
    } else throw new AuthError("Thao tác này không nhận tệp.");
  }
  return { action, data };
}
