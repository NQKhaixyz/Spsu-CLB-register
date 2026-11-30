import { BaccaratError, parseBaccaratLiveCommand } from "../../../../lib/baccarat";
import { applyBaccaratLiveBets, baccaratLiveView, baccaratNeedsTick, GameRuleError, tickBaccaratTable } from "../../../../lib/games";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof BaccaratError || error instanceof GameRuleError)
    return json({ error: error.message }, error.status);
  console.error("baccarat", error);
  return json({ error: "Chưa xử lý được ván Baccarat. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    const now = Date.now();
    if (!baccaratNeedsTick(user.club.games, now, false)) {
      return json(baccaratLiveView(user.club, user.member.id, user.revision, now));
    }
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
        throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      tickBaccaratTable(current, now);
    });
    return json(baccaratLiveView(club, user.member.id, revision, now));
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
    catch { throw new BaccaratError("Thao tác không hợp lệ"); }
    const command = parseBaccaratLiveCommand(decoded);
    const now = Date.now();
    const { club, revision } = await mutate(user.userId, current => {
      const member = current.members.find(item => item.id === user.member.id && item.userId === user.userId && item.active);
      if (!member) throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      applyBaccaratLiveBets(current, { id: member.id, name: member.name }, command, now);
    });
    return json(baccaratLiveView(club, user.member.id, revision, now));
  } catch (error) {
    return failure(error);
  }
}
