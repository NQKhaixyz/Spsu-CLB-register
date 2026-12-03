import { getNativeUserWithRoster } from "../../../lib/native-auth";
import { regulationFormTemplate } from "../../../lib/regulation-form";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getNativeUserWithRoster(request);
  if (!user) return Response.json({ error: "Vui lòng đăng nhập" }, { status: 401, headers });
  if (user.member.role !== "admin") return Response.json({ error: "Chỉ BĐH được mở mẫu Form" }, { status: 403, headers });
  return Response.json(regulationFormTemplate, { headers });
}
