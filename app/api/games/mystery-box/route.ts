import { applyMysteryBoxCommand, GameRuleError, mysteryBoxView } from "../../../../lib/games";
import { MysteryRuleError, parseMysteryCommand } from "../../../../lib/mystery-box";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof GameRuleError || error instanceof MysteryRuleError)
    return json({ error: error.message }, error.status);
  console.error("mystery-box", error);
  return json({ error: "Chưa tải được phòng. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    return json(mysteryBoxView(user.club, user.member.id, user.revision, Date.now()));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 2_000, "Thao tác trò chơi không hợp lệ");
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return json({ error: "Thao tác trò chơi không hợp lệ" }, 400);
    }
    const command = parseMysteryCommand(body);
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
        throw new AuthError("Vui lòng đăng nhập để chơi", 401);
      applyMysteryBoxCommand(current, user.member.id, command, Date.now());
    });
    return json(mysteryBoxView(club, user.member.id, revision, Date.now()));
  } catch (error) {
    return failure(error);
  }
}
