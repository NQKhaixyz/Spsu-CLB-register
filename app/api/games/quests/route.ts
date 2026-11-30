import { DailyQuestError, parseDailyQuestCommand, type DailyQuestClaimReceipt } from "../../../../lib/daily-quests";
import { applyDailyQuestCommand, dailyQuestsView, GameRuleError } from "../../../../lib/games";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof DailyQuestError || error instanceof GameRuleError) {
    return json({ error: error.message }, error.status);
  }
  console.error("daily-quests", error);
  return json({ error: "Chưa cập nhật được Nhiệm vụ hằng ngày. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để xem nhiệm vụ hằng ngày" }, 401);
    return json({ ...dailyQuestsView(user.club, user.member.id, Date.now()), revision: user.revision });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để nhận thưởng nhiệm vụ" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 2_048, "Thao tác nhiệm vụ không hợp lệ");
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new DailyQuestError("Thao tác nhiệm vụ không hợp lệ", 400); }
    const command = parseDailyQuestCommand(decoded);
    let receipt: DailyQuestClaimReceipt | undefined;
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active)) {
        throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      }
      receipt = applyDailyQuestCommand(current, user.member.id, command, Date.now());
    });
    return json({ ...receipt!, ...dailyQuestsView(club, user.member.id, Date.now()), revision });
  } catch (error) {
    return failure(error);
  }
}
