import { applyGameChatMessage, GameChatError, gameChatUnreadCount, gameChatView, isRetainedChatMessage, parseGameChatCommand, type GameChatMessage } from "../../../../lib/game-chat";
import { getNativeUserWithClub, getNativeUserWithRoster, markWorkspaceChatRead, onlineWorkspaceMembers } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

type ChatViewer = NonNullable<Awaited<ReturnType<typeof getNativeUserWithRoster>>>;
function unreadStatus(user: ChatViewer, now: number, readThrough = user.chatReadAt) {
  return { unreadCount: gameChatUnreadCount(user.club, user.member.id, readThrough, now), readThrough, revision: user.revision };
}

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof GameChatError)
    return json({ error: error.message }, error.status);
  console.error("game-chat", error);
  return json({ error: "Chưa cập nhật được Chat. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithRoster(request, { includeChat: true });
    if (!user) return json({ error: "Vui lòng đăng nhập để xem Chat" }, 401);
    const now = Date.now();
    const params = new URL(request.url).searchParams;
    const unread = unreadStatus(user, now);
    if (params.get("summary") === "1") return json(unread);
    const onlineMembers = params.get("online") === "1"
      ? await onlineWorkspaceMembers(user.club, now).catch(error => {
          console.error("game-chat:online-members", error);
          return undefined;
        })
      : undefined;
    return json({ ...gameChatView(user.club, now), ...unread, onlineMembers });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    verifyOrigin(request);
    const user = await getNativeUserWithRoster(request, { includeChat: true });
    if (!user) return json({ error: "Vui lòng đăng nhập để xem Chat" }, 401);
    const bytes = await readBody(request, "application/json", 512, "Tin nhắn không hợp lệ");
    let decoded: { messageId?: unknown } | null;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new GameChatError("Tin nhắn không hợp lệ", 400); }
    const messageId = decoded?.messageId;
    if (typeof messageId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(messageId))
      throw new GameChatError("Tin nhắn không hợp lệ", 400);
    const now = Date.now();
    const message = user.club.games?.chat?.find(row => row.id === messageId && isRetainedChatMessage(row, now));
    if (!message) return json({ error: "Tin nhắn không còn trong Chat" }, 404);
    if (message.at > user.chatReadAt) await markWorkspaceChatRead(user.accountId, message.at);
    return json(unreadStatus(user, now, Math.max(user.chatReadAt, message.at)));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để nhắn tin" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 2_048, "Tin nhắn không hợp lệ");
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new GameChatError("Tin nhắn không hợp lệ", 400); }
    const command = parseGameChatCommand(decoded);
    let posted: GameChatMessage | undefined;
    const { club, revision } = await mutate(user, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
        throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      posted = applyGameChatMessage(current, user.member.id, command, Date.now());
    });
    return json({ message: posted!, ...gameChatView(club, Date.now()), revision });
  } catch (error) {
    return failure(error);
  }
}
