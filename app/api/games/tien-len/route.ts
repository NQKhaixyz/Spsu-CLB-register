import { applyTienLenCreditsCommand, GameRuleError, tickTienLenCreditsRoom, tienLenCreditsView } from "../../../../lib/games";
import { parseTienLenCommand, TienLenError, tienLenNeedsTick, tienLenRoomFor } from "../../../../lib/tien-len";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof TienLenError || error instanceof GameRuleError)
    return json({ error: error.message }, error.status);
  console.error("tien-len", error);
  return json({ error: "Chưa cập nhật được Tiến Lên Miền Nam. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    const memberId = user.member.id, now = Date.now();
    const room = tienLenRoomFor(user.club.games?.tienLenRooms, memberId, now);
    if (!tienLenNeedsTick(room, now))
      return json({ ...tienLenCreditsView(user.club, memberId, now), revision: user.revision });
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === memberId && member.userId === user.userId && member.active))
        throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      tickTienLenCreditsRoom(current, memberId, Date.now());
    });
    return json({ ...tienLenCreditsView(club, memberId, Date.now()), revision });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 4_000, "Thao tác không hợp lệ");
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new TienLenError("Thao tác không hợp lệ"); }
    const command = parseTienLenCommand(decoded);
    const { club, revision } = await mutate(user.userId, current => {
      const member = current.members.find(item => item.id === user.member.id && item.userId === user.userId && item.active);
      if (!member) throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      applyTienLenCreditsCommand(current, member, command, Date.now());
    });
    return json({ ...tienLenCreditsView(club, user.member.id, Date.now()), revision });
  } catch (error) {
    return failure(error);
  }
}
