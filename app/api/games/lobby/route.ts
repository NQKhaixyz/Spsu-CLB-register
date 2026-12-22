import { vietnamDayKey } from "../../../../lib/daily-quests";
import { drawGameLobbyHammer, gameLobbySurprise, gameLobbyView, settledGameLobbySurprise } from "../../../../lib/game-lobby";
import { applyLobbyHammer, drawHammerPercent } from "../../../../lib/games";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { AuthError } from "../../../../lib/password";
import { verifyOrigin } from "../../../../lib/photo-upload";
import { readState, writeState } from "../../../../lib/store";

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

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để xem phòng chơi" }, 401);
    const day = new URL(request.url).searchParams.get("surprise");
    const memberId = user.member.id;
    const percent = drawHammerPercent(1);
    for (let attempt = 0; attempt < 5; attempt++) {
      const { club, revision } = attempt === 0 ? user : await readState(user.userId, false);
      if (!club.members.some(member => member.id === memberId && member.userId === user.userId && member.active))
        return json({ error: "Vui lòng đăng nhập để xem phòng chơi" }, 401);
      const now = Date.now();
      if (day !== vietnamDayKey(now)) return json({ error: "Lượt Búa đã sang ngày khác" }, 409);
      const previous = club.games?.lobbyHammer;
      if (previous && previous.day >= day)
        return json({ ...gameLobbyView(club, memberId, revision, now), surprise: settledGameLobbySurprise(club, memberId, day) });
      const draw = await drawGameLobbyHammer(club, memberId, now);
      const surprise = draw && applyLobbyHammer(club, draw, now, percent);
      if (!surprise) return json(gameLobbyView(club, memberId, revision, now));
      if (await writeState(club, revision))
        return json({ ...gameLobbyView(club, memberId, revision + 1, now), surprise });
    }
    return json({ error: "Ví đang được cập nhật. Vui lòng thử lại" }, 503);
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.message }, error.status);
    console.error("games:lobby:hammer", error);
    return json({ error: "Chưa xử lý được lượt Búa" }, 503);
  }
}
