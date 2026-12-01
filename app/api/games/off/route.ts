import { applyOffGameCommand, GameRuleError, offGameView } from "../../../../lib/games";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { OffGameError, parseOffGameCommand } from "../../../../lib/off-game";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});
const signIn = "Vui lòng đăng nhập để chơi";

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof OffGameError || error instanceof GameRuleError)
    return json({ error: error.message }, error.status);
  console.error("games:off", error);
  return json({ error: "Chưa cập nhật được phòng. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: signIn }, 401);
    return json(offGameView(user.club, user.member.id, user.revision));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: signIn }, 401);
    const bytes = await readBody(request, "application/json", 24_000, "Thao tác Trò chơi off không hợp lệ");
    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return json({ error: "Thao tác Trò chơi off không hợp lệ" }, 400);
    }
    const command = parseOffGameCommand(input);
    const { club, revision } = await mutate(user.userId, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
        throw new AuthError(signIn, 401);
      applyOffGameCommand(current, user.member.id, command, Date.now());
    });
    return json(offGameView(club, user.member.id, revision));
  } catch (error) {
    return failure(error);
  }
}
