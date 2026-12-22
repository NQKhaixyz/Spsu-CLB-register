import { gameLobbySurprise, gameLobbyView } from "../../../../lib/game-lobby";
import { getNativeUserWithClub } from "../../../../lib/native-auth";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để xem phòng chơi" }, 401);
    const now = Date.now();
    const surprise = await gameLobbySurprise(user.club, user.member.id, now);
    return json({ ...gameLobbyView(user.club, user.member.id, user.revision, now), surprise });
  } catch (error) {
    console.error("games:lobby", error);
    return json({ error: "Chưa tải được phòng chơi. Vui lòng thử lại" }, 503);
  }
}
