import { env } from "cloudflare:workers";
import { formTemplateKey, requireTemplateAdmin, templateSummaries, type FormTemplateContent } from "../../../lib/form-templates";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { AuthError } from "../../../lib/password";
import { privatePhotoHeaders } from "../../../lib/photo-upload";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: privatePhotoHeaders });

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập" }, 401);
    requireTemplateAdmin(user.member);
    const id = new URL(request.url).searchParams.get("id");
    if (id === null) return json(templateSummaries(user.club));
    const record = user.club.formTemplates?.find(item => item.id === id);
    if (!record) return json({ error: "Không tìm thấy mẫu Form" }, 404);
    const body = await env.BUCKET?.get(formTemplateKey(record.definitionId));
    if (!body) return json({ error: "Chưa tải được mẫu, hãy mở lại thư viện Form" }, 503);
    const definition = await body.json<FormTemplateContent>();
    return json({ ...definition, id: record.id, version: record.version ?? 0,
      questions: definition.questions.map(({ explanation: _explanation, ...question }) => question) });
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.message }, error.status);
    console.error("form-templates:get", error);
    return json({ error: "Chưa tải được thư viện Form" }, 500);
  }
}
