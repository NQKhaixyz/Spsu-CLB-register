import { applyBlackjackCommand, applyBlackjackRoomCommand, applyGameCommand, creditsRanking, drawBlackjackDeck, equipGameTitle, GAME_RULES_VERSION, GameRuleError, gamesView, parseGameCommand, xoSize } from "../../../lib/games";
import { BLACKJACK_ROOM_DECKS, isBlackjackRoomCommand } from "../../../lib/blackjack-room";
import { retiredGameResponse } from "../../../lib/games-availability";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { AuthError } from "../../../lib/password";
import { readBody, verifyOrigin } from "../../../lib/photo-upload";
import { mutate } from "../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});
const supportsLargeBoard = (rules: string | null) => rules !== null && ["2", "3", "4", "5", "6", GAME_RULES_VERSION].includes(rules);

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    const query = new URL(request.url).searchParams;
    if (query.get("view") === "rank")
      return json(creditsRanking(user.club, user.revision, user.member.id));
    return json(gamesView(user.club, user.member.id, user.revision, !supportsLargeBoard(query.get("rules"))));
  } catch (error) {
    console.error("games:get", error);
    return json({ error: "Chưa tải được trò chơi" }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 1_500, "Thao tác trò chơi không hợp lệ");
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return json({ error: "Thao tác trò chơi không hợp lệ" }, 400);
    }
    if (new URL(request.url).searchParams.get("view") === "rank") {
      if (!body || typeof body !== "object" || !Object.hasOwn(body, "title"))
        return json({ error: "Chọn một danh hiệu hợp lệ" }, 400);
      const { club, revision } = await mutate(user, current => {
        if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
          throw new AuthError("Vui lòng đăng nhập để chọn danh hiệu", 401);
        equipGameTitle(current, user.member.id, (body as { title: unknown }).title);
      });
      return json(creditsRanking(club, revision, user.member.id));
    }
    const command = parseGameCommand(body);
    if (command.kind === "spin" || command.kind === "autoSpin" || command.kind === "flip") return retiredGameResponse();
    if (command.kind === "blackjackStart")
      throw new GameRuleError("Blackjack hiện chơi theo phòng. Tải lại để vào phòng", 409);
    const largeBoard = supportsLargeBoard(new URL(request.url).searchParams.get("rules"));
    if (command.kind === "create" && !largeBoard)
      throw new GameRuleError("Tải bản mới của Nhịp Đội để tạo phòng XO 20 × 20", 409);
    const deck = command.kind === "blackjackRoomStart" ? drawBlackjackDeck(BLACKJACK_ROOM_DECKS) : undefined;
    const at = Date.now();
    const { club, revision } = await mutate(user, current => {
      if (!current.members.some(member => member.id === user.member.id && member.userId === user.userId && member.active))
        throw new AuthError("Vui lòng đăng nhập để chơi", 401);
      if (command.kind === "blackjackMove") {
        applyBlackjackCommand(current, user.member.id, command, at);
        return;
      }
      if (isBlackjackRoomCommand(command)) {
        applyBlackjackRoomCommand(current, user.member.id, command, at, deck);
        return;
      }
      if (!largeBoard && current.games?.rooms.some(room => room.id === command.id && xoSize(room) !== 3))
        throw new GameRuleError("Tải bản mới của Nhịp Đội để chơi trên bàn 20 × 20", 409);
      applyGameCommand(current, user.member.id, command, at);
    });
    return json(gamesView(club, user.member.id, revision, !largeBoard));
  } catch (error) {
    if (error instanceof GameRuleError || error instanceof AuthError) return json({ error: error.message }, error.status);
    console.error("games:post", error);
    return json({ error: "Chưa lưu được thao tác, vui lòng thử lại" }, 503);
  }
}
