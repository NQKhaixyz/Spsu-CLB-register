import { formResponseKey } from "./club-forms";
import { readState } from "./store";

export async function deliverFormEmails(env: Cloudflare.Env, now = Date.now()) {
  const { DB: db, RESEND_API_KEY: apiKey, FORM_MAIL_FROM: from } = env;
  if (!db || !apiKey || !from) return;
  const { club } = await readState("", false);
  const jobs = (club.forms ?? []).flatMap(form => form.responses.flatMap(response => response.emailJob &&
    now - response.emailJob.createdAt < 86_400_000 ? [{ form, response, ...response.emailJob }] : []));
  if (!jobs.length) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS form_email_delivery (id TEXT PRIMARY KEY, sent_at INTEGER NOT NULL)").run();
  const ids = jobs.map(job => `${job.form.id}/${formResponseKey(job.response)}`);
  const sent = await db.prepare(`SELECT id FROM form_email_delivery WHERE id IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(ids)).all<{ id: string }>();
  const completed = new Set(sent.results.map(row => row.id));
  for (const job of jobs.filter((_, index) => !completed.has(ids[index])).slice(0, 8)) {
    const id = `${job.form.id}/${formResponseKey(job.response)}`;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `form-response/${id}` },
      body: JSON.stringify({ from, to: [job.to], subject: `Nhịp Đội · Có lượt nộp Form mới`,
        text: `Có một lượt trả lời mới cho ${job.title}. Mở Nhịp Đội và vào Bài tập, mục Form để xem.` }),
    });
    if (!response.ok) {
      console.error("form-email:provider", response.status);
      continue;
    }
    await db.prepare("INSERT OR IGNORE INTO form_email_delivery (id,sent_at) VALUES (?,?)").bind(id, now).run();
  }
  await db.prepare("DELETE FROM form_email_delivery WHERE sent_at < ?").bind(now - 172_800_000).run();
}
