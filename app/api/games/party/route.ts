import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { GameRuleError, trackDailyQuest } from "../../../../lib/games";
import { isRetiredGame, retiredGameResponse } from "../../../../lib/games-availability";
import { AuthError } from "../../../../lib/password";
import { isPartyGame } from "../../../../lib/party-game-info";
import { applyPartyCommand, parsePartyCommand, partyView, PartyGameError } from "../../../../lib/party-games";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

async function handle(request: Request, update: boolean) {
  try {
    const query = new URL(request.url).searchParams;
    const game = query.get("game");
    if (isRetiredGame(game)) return retiredGameResponse();
    if (!isPartyGame(game)) return json({ error: "Không tìm thấy trò chơi." }, 404);
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi." }, 401);
    if (!update) return json(partyView(user.club, game, user.member.id, user.revision, Date.now(), query.get("room") ?? undefined));
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 3000, "Thao tác phòng chơi không hợp lệ.");
    let data: unknown;
    try { data = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { return json({ error: "Thao tác phòng chơi không hợp lệ." }, 400); }
    const command = parsePartyCommand(data);
    const { club, revision, result } = await mutate(user, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
        throw new AuthError("Vui lòng đăng nhập để chơi.", 401);
      const now = Date.now();
      const roomId = applyPartyCommand(current, game, user.member.id, command, now);
      if (game === "noi-tu" && command.action === "word")
        trackDailyQuest(current, user.member.id, game, now);
      return roomId;
    });
    return json(partyView(club, game, user.member.id, revision, Date.now(), result));
  } catch (error) {
    if (error instanceof AuthError || error instanceof PartyGameError || error instanceof GameRuleError)
      return json({ error: error.message }, error.status);
    console.error("games:party", error);
    return json({ error: "Chưa tải được phòng chơi. Vui lòng thử lại." }, 503);
  }
}

export const GET = (request: Request) => handle(request, false);
export const POST = (request: Request) => handle(request, true);
