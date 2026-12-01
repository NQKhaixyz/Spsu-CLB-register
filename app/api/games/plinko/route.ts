import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { applyPlinkoDrop, GameRuleError, plinkoView } from "../../../../lib/games";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { parsePlinkoCommand, PlinkoError } from "../../../../lib/plinko";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof PlinkoError || error instanceof GameRuleError) {
    return json({ error: error.message }, error.status);
  }
  console.error("plinko", error);
  return json({ error: "Chưa xử lý được lượt thả Plinko. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    return json(plinkoView(user.club, user.member.id, user.revision));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 2_048, "Thao tác không hợp lệ");
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new PlinkoError("Thao tác Plinko không hợp lệ", 400); }
    const command = parsePlinkoCommand(decoded);
    const now = Date.now();
    let drop: ReturnType<typeof applyPlinkoDrop> | undefined;
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active)) {
        throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      }
      drop = applyPlinkoDrop(current, user.member.id, command, now);
    });
    return json({ drop: drop!, ...plinkoView(club, user.member.id, revision) });
  } catch (error) {
    return failure(error);
  }
}
