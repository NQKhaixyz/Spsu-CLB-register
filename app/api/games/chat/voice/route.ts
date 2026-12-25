import { env } from "cloudflare:workers";
import { z } from "zod";
import { getNativeUserWithRoster } from "../../../../../lib/native-auth";
import { AuthError } from "../../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../../lib/photo-upload";
import { ensureVoiceChat, joinVoiceChat, leaveVoiceChat, muteVoiceChat, readVoiceChat, sendVoiceSignal } from "../../../../../lib/voice-chat-storage";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const peerId = z.string().uuid();
const signal = z.union([
  z.object({ type: z.enum(["offer", "answer"]), sdp: z.string().min(1).max(16_384) }),
  z.object({ type: z.literal("ice"), candidate: z.object({
    candidate: z.string().min(1).max(2_048), sdpMid: z.string().max(64).nullish(),
    sdpMLineIndex: z.number().int().min(0).max(16).nullish(), usernameFragment: z.string().max(128).nullish(),
  }) }),
]);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join") }),
  z.object({ action: z.literal("leave"), peerId }),
  z.object({ action: z.literal("mute"), peerId, muted: z.boolean() }),
  z.object({ action: z.literal("signal"), peerId, to: peerId, signal }),
]);

async function voiceRequest(request: Request, operation: (db: D1Database, user: NonNullable<Awaited<ReturnType<typeof getNativeUserWithRoster>>>) => Promise<Response>) {
  try {
    verifyOrigin(request);
    const user = await getNativeUserWithRoster(request);
    if (!user) return json({ error: "Đăng nhập để tham gia thoại." }, 401);
    if (!env.DB) return json({ error: "Chưa kết nối được phòng thoại." }, 503);
    await ensureVoiceChat(env.DB);
    return await operation(env.DB, user);
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.message }, error.status);
    console.error("voice-chat", error);
    return json({ error: "Chưa kết nối được phòng thoại." }, 503);
  }
}

export function GET(request: Request) {
  return voiceRequest(request, async (db, user) => {
    const params = new URL(request.url).searchParams;
    const peer = peerId.safeParse(params.get("peer"));
    const after = Number(params.get("after") ?? 0);
    if (!peer.success || !Number.isSafeInteger(after) || after < 0) return json({ error: "Phiên thoại không hợp lệ." }, 400);
    const members = new Set(user.club.members.filter(member => member.active && member.userId).map(member => member.id));
    return json(await readVoiceChat(db, user.member.id, peer.data, after, members, Date.now()));
  });
}

export function POST(request: Request) {
  return voiceRequest(request, async (db, user) => {
    const bytes = await readBody(request, "application/json", 24_576, "Tín hiệu thoại quá dài.");
    let input: unknown;
    try { input = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { return json({ error: "Thao tác thoại không hợp lệ." }, 400); }
    const result = command.safeParse(input);
    if (!result.success) return json({ error: "Thao tác thoại không hợp lệ." }, 400);
    const data = result.data;
    const memberId = user.member.id;
    const now = Date.now();
    if (data.action === "join") return json({ peerId: await joinVoiceChat(db, memberId, now) });
    if (data.action === "leave") await leaveVoiceChat(db, memberId, data.peerId);
    if (data.action === "mute") await muteVoiceChat(db, memberId, data.peerId, data.muted, now);
    if (data.action === "signal") await sendVoiceSignal(db, memberId, data.peerId, data.to, data.signal, now);
    return json({ ok: true });
  });
}
