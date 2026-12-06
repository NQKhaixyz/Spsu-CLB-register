import { env } from "cloudflare:workers";
import ExcelJS from "exceljs";
import { formAdminResponseId, formIsGuest, formResponseKey, formResult, officialFormResult, type ClubForm, type FormResponse } from "../../../lib/club-forms";
import { canGradeAssignment, linkedAssignment } from "../../../lib/club-assignments";
import { readFormAnswers } from "../../../lib/form-attempts";
import { correctFormAnswer, formatFormAnswer, questionScore, questionType, visibleFormQuestion, type FormAnswer } from "../../../lib/form-questions";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { isNoticeId } from "../../../lib/notification-types";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const time = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh", hourCycle: "h23" });

async function loadAnswers(db: D1Database, form: ClubForm) {
  const requested = form.responses;
  const keys = new Set(requested.map(formResponseKey));
  const result = new Map(requested.filter(item => item.answers).map(item => [formResponseKey(item), item.answers!]));
  if (requested.some(item => !item.answers)) {
    const { results } = await db.prepare("SELECT member_id, answers FROM club_form_answers WHERE form_id=?")
      .bind(form.id).all<{ member_id: string; answers: string }>();
    for (const record of results) if (keys.has(record.member_id)) result.set(record.member_id, JSON.parse(record.answers) as FormAnswer[]);
  }
  if (requested.some(item => !result.has(formResponseKey(item)))) throw new Error("Form response payload could not be loaded");
  return result;
}

const csvCell = (value: unknown) => {
  const raw = String(value ?? "");
  const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
};

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập." }, 401);
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    const admin = user.member.role === "admin";
    const form = isNoticeId(id) ? user.club.forms?.find(item => item.id === id) : undefined;
    const memberId = query.get("member");
    const attempt = query.get("attempt");
    const work = form && linkedAssignment(user.club, form.id);
    const assignedGrader = !!memberId && !!work && work.id === query.get("assignment") && canGradeAssignment(work, user.member, memberId);
    const mayReview = admin || assignedGrader;
    if (!form || (!mayReview && (form.draft || !form.recipients.includes(user.member.id))))
      return json({ error: "Không tìm thấy Form." }, 404);
    const db = env.DB!;
    if (memberId !== null || attempt !== null) {
      const row = form.responses.findLast(item => {
        if (!mayReview && item.memberId !== user.member.id) return false;
        if (admin && form.settings?.recordName === false && memberId !== null) return false;
        if (memberId !== null && item.memberId !== memberId) return false;
        return !attempt || (mayReview ? formAdminResponseId(form, item) : formResponseKey(item)) === attempt;
      });
      if (!row || (!mayReview && form.settings?.saveResponses === false && !form.settings.receipt && !form.settings.editResponses))
        return json({ error: "Không tìm thấy bài nộp." }, 404);
      const answers = row.answers ?? await readFormAnswers(db, form.id, formResponseKey(row));
      if (!answers) throw new Error("Form response payload could not be loaded");
      const result = formResult(form, row, mayReview);
      if (admin && row.draftFeedback !== undefined) result.feedback = row.draftFeedback;
      if (admin && (form.settings?.recordName === false || formIsGuest(row.memberId))) {
        result.memberId = "";
        result.id = formAdminResponseId(form, row);
      }
      return json({ answers, result, editedAt: row.editedAt ?? row.submittedAt,
        questions: form.questions.map(question => visibleFormQuestion(question, mayReview || result.points !== undefined || form.settings?.practice === true)),
        ...(admin ? { marks: row.draftMarks ?? row.marks ?? {}, toGrade: row.toGrade ?? [] } : {}) });
    }
    if (!admin) return json({ error: "Chỉ BĐH được xem kết quả toàn Form." }, 403);
    const answers = await loadAnswers(db, form);
    const groups = new Map<string, FormResponse[]>();
    for (const response of form.responses) {
      const rows = groups.get(response.memberId) ?? [];
      rows.push(response);
      groups.set(response.memberId, rows);
    }
    const official = [...groups.values()].flatMap(rows => officialFormResult(form, rows, true) ?? []);
    const scored = official.filter(result => result.points !== undefined && !result.pending).map(result => result.points!);
    const stats = {
      submissions: form.responses.length, participants: groups.size,
      assignedSubmitted: form.recipients.filter(id => groups.has(id)).length,
      average: scored.length ? Number((scored.reduce((total, score) => total + score, 0) / scored.length).toFixed(2)) : null,
      high: scored.length ? Math.max(...scored) : null, low: scored.length ? Math.min(...scored) : null,
      pass: official.filter(result => result.pass === "pass" || result.attendancePassed === true).length,
      fail: official.filter(result => result.pass === "fail" || result.attendancePassed === false).length,
    };
    const questions = form.questions.map((question, index) => {
        const type = questionType(question);
        const counts = Array.from({ length: type === "rating" ? question.scale ?? 0 : question.options.length }, () => 0);
        let answered = 0;
        let correct = 0;
        const statements = question.statements?.map(() => counts.map(() => 0));
        for (const values of answers.values()) {
          const answer = values[index];
          if (answer === null || answer === undefined) continue;
          answered++;
          if (correctFormAnswer(question, answer)) correct++;
          if (type === "choice" && typeof answer === "number") counts[answer]++;
          if (type === "rating" && typeof answer === "number") counts[answer - 1]++;
          if (type === "multiple" && Array.isArray(answer)) answer.forEach(choice => counts[choice]++);
          if (type === "likert" && Array.isArray(answer)) answer.forEach((choice, row) => { if (statements) statements[row][choice]++; });
        }
        return { answered, counts: ["choice", "multiple", "rating"].includes(type) ? counts : [], statements,
          ...(questionScore(question) === "auto" ? { correct, correctRate: answered ? correct / answered : 0 } : {}) };
      });
    const format = query.get("format");
    if (format !== "xlsx" && format !== "csv") return json({ questions, stats });
    const members = new Map(user.club.members.map(m => [m.id, m]));
    const anonymous = form.settings?.recordName === false;
    const headings = ["Thành viên", "MSSV", "Giờ nộp", "Điểm", "Câu chờ chấm", "Phiếu điểm danh", "Nhận xét",
      ...form.questions.map((q, index) => `${index + 1}. ${q.prompt}`), "Lượt", "Đúng", "Sai", "Kết quả"];
    const ids = [...new Set([...(anonymous ? [] : form.recipients), ...groups.keys()])];
    const statuses = { pass: "Đạt", fail: "Chưa đạt", pending: "Chờ chấm" };
    const rows = ids.flatMap(id => {
      const person = anonymous || formIsGuest(id) ? undefined : members.get(id);
      const attempts = groups.get(id) ?? [];
      if (!attempts.length) return [[person?.name ?? "", person?.studentId ?? "", "Chưa nộp"]];
      return attempts.map((response, index) => {
        const result = formResult(form, response, true);
        const values = answers.get(formResponseKey(response));
        return [person?.name ?? "Ẩn danh", person?.studentId ?? "", time.format(result.submittedAt), result.points ?? "",
          result.pending ?? "", result.attendancePassed === undefined ? "" : result.attendancePassed ? "Đạt" : "Chưa đạt",
          result.feedback ?? "", ...form.questions.map((q, index) => formatFormAnswer(q, values?.[index] ?? null)),
          index + 1, result.correct ?? "", result.incorrect ?? "", result.pass ? statuses[result.pass] : ""];
      });
    });
    if (format === "csv") return new Response("\uFEFF" + [headings, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n"), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="form-${form.id}.csv"` },
    });
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Câu trả lời", { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.addRow(headings);
    sheet.columns.forEach((column, index) => { column.width = index === 0 ? 28 : index >= 6 ? 36 : 18; });
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
    sheet.addRows(rows);
    const totals = book.addWorksheet("Điểm chính thức");
    totals.addRow(["Thành viên", "Lượt", "Điểm chính thức", "Điểm đầu", "Điểm cuối", "Cao nhất", "Trung bình", "Kết quả"]);
    for (const [id, attempts] of groups) {
      const points = attempts.map(attempt => formResult(form, attempt, true).points).filter((value): value is number => value !== undefined);
      const result = officialFormResult(form, attempts, true);
      totals.addRow([anonymous || formIsGuest(id) ? "Ẩn danh" : members.get(id)?.name ?? "Thành viên", attempts.length,
        result?.points, points[0], points.at(-1), points.length ? Math.max(...points) : undefined,
        points.length ? Number((points.reduce((total, value) => total + value, 0) / points.length).toFixed(2)) : undefined,
        result?.pass ? statuses[result.pass] : ""]);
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
