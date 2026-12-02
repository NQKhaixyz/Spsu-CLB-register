import { env } from "cloudflare:workers";
import { androidFcmSettings } from "../../../lib/android-fcm";
import { disableAndroidPush, installationFrom, pushTokenFrom, registerAndroidPush, rotateAndroidPush } from "../../../lib/android-push";
import { getNativeUserWithClub, workspaceSessionHash } from "../../../lib/native-auth";
import { AuthError } from "../../../lib/password";
import { readBody, verifyOrigin } from "../../../lib/photo-upload";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const empty = (status: number) => new Response(null, { status, headers });

export async function GET(request: Request) {
  const config = androidFcmSettings(env);
  if (!config || !env.DB) return empty(503);
  const user = await getNativeUserWithClub(request);
  if (!user) return empty(401);
  return Response.json({ ...config.android, memberId: user.member.id }, { headers });
}

export async function POST(request: Request) {
  const db = env.DB;
  if (!db || !androidFcmSettings(env)) return empty(503);
  try {
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 8192, "Dữ liệu thiết bị không hợp lệ");
    const data = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) return empty(400);
    if (data.action === "disable") {
      const device = installationFrom(data);
      if (!device) return empty(400);
      await disableAndroidPush(db, device);
      return empty(204);
    }
    const device = pushTokenFrom(data);
    if (!device) return empty(400);
    if (data.action === "rotate") return empty(await rotateAndroidPush(db, device) ? 204 : 404);
    if (data.action !== "register") return empty(400);
    const [user, session] = await Promise.all([getNativeUserWithClub(request), workspaceSessionHash(request)]);
    if (!user || !session) return empty(401);
    if (data.memberId !== user.member.id) return empty(409);
    return empty(await registerAndroidPush(db, device, session, user.member.id, user.userId) ? 204 : 409);
  } catch (error) {
    if (error instanceof AuthError) return empty(error.status);
    if (error instanceof SyntaxError) return empty(400);
    // SQLite may include a registration token in its error text.
    console.error("android-push: unable to update device");
    return empty(500);
  }
}
