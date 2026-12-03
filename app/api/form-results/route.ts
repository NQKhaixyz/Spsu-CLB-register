import { env } from "cloudflare:workers";
import ExcelJS from "exceljs";
import { formResult, type ClubForm } from "../../../lib/club-forms";
import { formatFormAnswer, questionType, type FormAnswer } from "../../../lib/form-questions";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { isNoticeId } from "../../../lib/notification-types";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const time = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh", hourCycle: "h23" });

async function loadAnswers(db: D1Database, form: ClubForm, memberId?: string) {
  const requested = memberId === undefined ? form.responses : form.responses.filter(item => item.memberId === memberId);
  const result = new Map(requested.filter(item => item.answers).map(item => [item.memberId, item.answers!]));
  if (requested.some(item => !item.answers)) {
    const records = db.prepare("SELECT member_id, answers FROM club_form_answers WHERE form_id=?");
    const { results } = memberId === undefined
      ? await records.bind(form.id).all<{ member_id: string; answers: string }>()
      : await db.prepare("SELECT member_id, answers FROM club_form_answers WHERE form_id=? AND member_id=?")
        .bind(form.id, memberId).all<{ member_id: string; answers: string }>();
    for (const record of results) result.set(record.member_id, JSON.parse(record.answers) as FormAnswer[]);
  }
  if (requested.some(item => !result.has(item.memberId))) throw new Error("Form response payload could not be loaded");
  return result;
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập." }, 401);
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    const admin = user.member.role === "admin";
    const form = isNoticeId(id) ? user.club.forms?.find(item => item.id === id) : undefined;
    if (!form || (!admin && !form.recipients.includes(user.member.id)))
      return json({ error: "Không tìm thấy Form." }, 404);
    const memberId = query.get("member");
    const db = env.DB!;
    if (memberId !== null) {
      if (!admin && memberId !== user.member.id) return json({ error: "Không tìm thấy bài nộp." }, 404);
      const result = form.responses.find(item => item.memberId === memberId);
      if (!result) return json({ error: "Không tìm thấy bài nộp." }, 404);
      const answers = (await loadAnswers(db, form, memberId)).get(memberId);
      return json({ answers, result: formResult(form, result, admin),
        ...(admin ? { marks: result.marks ?? {}, toGrade: result.toGrade ?? [] } : {}) });
    }
    if (!admin) return json({ error: "Chỉ BĐH được xem kết quả toàn Form." }, 403);
    const answers = await loadAnswers(db, form);
    if (query.get("format") !== "xlsx") {
      return json({ questions: form.questions.map((question, index) => {
        const type = questionType(question);
        const counts = Array.from({ length: type === "rating" ? question.scale ?? 0 : question.options.length }, () => 0);
        let answered = 0;
        for (const values of answers.values()) {
          const answer = values[index];
          if (answer === null || answer === undefined) continue;
          answered++;
          if (type === "choice" && typeof answer === "number") counts[answer]++;
          if (type === "rating" && typeof answer === "number") counts[answer - 1]++;
          if (type === "multiple" && Array.isArray(answer)) answer.forEach(choice => counts[choice]++);
        }
        return { answered, counts: ["choice", "multiple", "rating"].includes(type) ? counts : [] };
      }) });
    }
    const members = new Map(user.club.members.map(m => [m.id, m]));
    const responses = new Map(form.responses.map(item => [item.memberId, item]));
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Câu trả lời", { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.addRow(["Thành viên", "MSSV", "Giờ nộp", "Điểm", "Câu chờ chấm", "Phiếu điểm danh", "Nhận xét",
      ...form.questions.map((q, index) => `${index + 1}. ${q.prompt}`)]);
    sheet.columns.forEach((column, index) => { column.width = index === 0 ? 28 : index >= 6 ? 36 : 18; });
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
    for (const id of form.recipients) {
      const person = members.get(id);
      const response = responses.get(id);
      const result = response && formResult(form, response, true);
      const values = answers.get(id);
      sheet.addRow([person?.name ?? "", person?.studentId ?? "", result ? time.format(result.submittedAt) : "Chưa nộp",
        result?.points ?? "", result?.pending ?? "", result?.attendancePassed === undefined ? "" : result.attendancePassed ? "Đạt" : "Chưa đạt",
        result?.feedback ?? "", ...form.questions.map((q, index) => formatFormAnswer(q, values?.[index] ?? null))]);
    }
    return new Response(await book.xlsx.writeBuffer(), { headers: {
      ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ket-qua-form-${form.id}.xlsx"`,
    } });
  } catch (error) {
    console.error("form-results", error);
    return json({ error: "Chưa đọc được kết quả Form. Vui lòng thử lại." }, 500);
  }
}
