import { applyChessCommand, chessRoomView, ChessRoomError, parseChessCommand } from "../../../../lib/co-vua-rooms";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

async function handle(request: Request, update: boolean) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    const memberId = user.member.id;
    if (!update) {
      const roomId = new URL(request.url).searchParams.get("room") ?? undefined;
      return json(chessRoomView(user.club, memberId, user.revision, Date.now(), roomId));
    }

    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 3000, "Thao tác bàn cờ không hợp lệ");
    let body: unknown;
    try { body = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { return json({ error: "Thao tác bàn cờ không hợp lệ" }, 400); }
    const command = parseChessCommand(body);
    const { club, revision, result } = await mutate(user, current => {
      if (!current.members.some(member => member.id === memberId && member.userId === user.userId && member.active))
        throw new AuthError("Vui lòng đăng nhập để chơi", 401);
      return applyChessCommand(current, memberId, command, Date.now());
    });
    return json(chessRoomView(club, memberId, revision, Date.now(), result));
  } catch (error) {
    if (error instanceof AuthError || error instanceof ChessRoomError) return json({ error: error.message }, error.status);
    console.error("games:co-vua", error);
    return json({ error: "Chưa tải được bàn cờ. Vui lòng thử lại" }, 503);
  }
}

export const GET = (request: Request) => handle(request, false);
export const POST = (request: Request) => handle(request, true);
