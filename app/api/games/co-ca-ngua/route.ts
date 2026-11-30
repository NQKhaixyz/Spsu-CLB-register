import { applyLudoCreditsCommand, GameRuleError, ludoCreditsView, tickLudoCreditsRoom } from "../../../../lib/games";
import { ludoNeedsTick, ludoRoomFor, LudoError, parseLudoCommand } from "../../../../lib/co-ca-ngua";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof LudoError || error instanceof GameRuleError)
    return json({ error: error.message }, error.status);
  console.error("co-ca-ngua", error);
  return json({ error: "Chưa cập nhật được Cờ Cá Ngựa. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    const memberId = user.member.id, now = Date.now();
    const room = ludoRoomFor(user.club.games?.ludoRooms, memberId, now);
    if (!ludoNeedsTick(room, now))
      return json({ ...ludoCreditsView(user.club, memberId, now), revision: user.revision });
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === memberId && member.userId === user.userId && member.active))
        throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      tickLudoCreditsRoom(current, memberId, Date.now());
    });
    return json({ ...ludoCreditsView(club, memberId, Date.now()), revision });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 2_000, "Thao tác không hợp lệ");
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new LudoError("Thao tác không hợp lệ"); }
    const command = parseLudoCommand(decoded);
    const { club, revision } = await mutate(user.userId, current => {
      const member = current.members.find(item => item.id === user.member.id && item.userId === user.userId && item.active);
      if (!member) throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      applyLudoCreditsCommand(current, member, command, Date.now());
    });
    return json({ ...ludoCreditsView(club, user.member.id, Date.now()), revision });
  } catch (error) {
    return failure(error);
  }
}
