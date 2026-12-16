import assert from "node:assert/strict";
import test from "node:test";
import { Chess } from "chess.js";
import { createClub } from "../lib/club";
import { chessPosition, chessResult, chooseChessBotMove, type ChessMove } from "../lib/co-vua";
import { applyChessCommand, ChessRoomError, chessRoomView, parseChessCommand } from "../lib/co-vua-rooms";
import { gameLobbyView } from "../lib/game-lobby";
import { WAITING_ROOM_TIMEOUT_MS } from "../lib/game-room-timeout";
import { dropMemberFromGames } from "../lib/games";

function fixture() {
  const club = createClub("chess-test");
  club.members = ["white", "black", "viewer"].map(id => ({
    id, name: id, studentId: id, role: "member", active: true,
    joined: "2026-10-01", extraDuties: false, availability: [],
  }));
  const now = Date.UTC(2026, 11, 16);
  const id = applyChessCommand(club, "white", { action: "create" }, now)!;
  return { club, now, id };
}

test("Chess waiting tables are joinable and ongoing positions are private to the two players", () => {
  const { club, now, id } = fixture();
  assert.deepEqual(chessRoomView(club, "viewer", 1, now).open, [{ id, hostId: "white" }]);
  assert.equal(gameLobbyView(club, "viewer", 1, now).rooms.find(room => room.id === id)?.game, "co-vua");
  assert.equal(applyChessCommand(club, "white", { action: "create" }, now + 1), id);
  const join = parseChessCommand({ action: "join", roomId: id.toLowerCase() });
  applyChessCommand(club, "black", join, now + 2);
  assert.equal(chessRoomView(club, "black", 2, now + 2, id).room?.guestId, "black");
  assert.equal(chessRoomView(club, "viewer", 2, now + 2, id).room, undefined);
  assert.equal(gameLobbyView(club, "viewer", 2, now + 2).rooms.some(room => room.id === id), false);
  assert.throws(() => applyChessCommand(club, "viewer", join, now + 3), { status: 409 });
  assert.throws(() => applyChessCommand(club, "white", { action: "cancel", roomId: id }, now + 3), { status: 409 });
  assert.throws(() => applyChessCommand(club, "viewer", { action: "resign", roomId: id, version: 1 }, now + 3), { status: 403 });
});

test("Chess only commits legal moves in order and stores the checkmate on the server", () => {
  const { club, now, id } = fixture();
  applyChessCommand(club, "black", { action: "join", roomId: id }, now);
  const move = (member: string, version: number, chessMove: ChessMove) =>
    applyChessCommand(club, member, { action: "move", roomId: id, version, move: chessMove }, now + version);
  assert.throws(() => move("white", 1, { from: "e2", to: "e5" }), { status: 400 });
  assert.throws(() => move("black", 1, { from: "e7", to: "e5" }), { status: 409 });
  move("white", 1, { from: "f2", to: "f3" });
  assert.throws(() => move("white", 1, { from: "f2", to: "f3" }), { status: 409 });
  move("black", 2, { from: "e7", to: "e5" });
  move("white", 3, { from: "g2", to: "g4" });
  move("black", 4, { from: "d8", to: "h4" });
  const room = chessRoomView(club, "white", 5, now + 5).room!;
  assert.deepEqual(room.result, { reason: "checkmate", winner: "b" });
  assert.deepEqual(chessPosition(room.moves).history(), ["f3", "e5", "g4", "Qh4#"]);
  assert.throws(() => move("white", 5, { from: "e2", to: "e3" }), { status: 409 });
});

test("Chess replay covers castling, en passant and repetition, and validates a server underpromotion", () => {
  const castle = chessPosition([
    { from: "e2", to: "e4" }, { from: "e7", to: "e5" }, { from: "g1", to: "f3" }, { from: "b8", to: "c6" },
    { from: "f1", to: "c4" }, { from: "g8", to: "f6" }, { from: "e1", to: "g1" },
  ]);
  assert.equal(castle.get("g1")?.type, "k");
  assert.equal(castle.get("f1")?.type, "r");

  const enPassant = chessPosition([
    { from: "e2", to: "e4" }, { from: "a7", to: "a6" }, { from: "e4", to: "e5" },
    { from: "d7", to: "d5" }, { from: "e5", to: "d6" },
  ]);
  assert.equal(enPassant.get("d5"), undefined);
  assert.equal(enPassant.get("d6")?.color, "w");
  const cycle = [
    { from: "g1", to: "f3" }, { from: "g8", to: "f6" }, { from: "f3", to: "g1" }, { from: "f6", to: "g8" },
  ] satisfies ChessMove[];
  assert.deepEqual(chessResult(chessPosition([...cycle, ...cycle])), { reason: "repetition", winner: null });

  const { club, now, id } = fixture();
  applyChessCommand(club, "black", { action: "join", roomId: id }, now);
  const moves: ChessMove[] = [
    { from: "a2", to: "a4" }, { from: "h7", to: "h5" }, { from: "a4", to: "a5" }, { from: "h5", to: "h4" },
    { from: "a5", to: "a6" }, { from: "h4", to: "h3" }, { from: "a6", to: "b7" }, { from: "h3", to: "g2" },
  ];
  moves.forEach((move, index) => applyChessCommand(club, index % 2 ? "black" : "white",
    { action: "move", roomId: id, version: index + 1, move }, now + index + 1));
  assert.throws(() => applyChessCommand(club, "white", { action: "move", roomId: id, version: 9, move: { from: "b7", to: "a8" } }, now + 9),
    ChessRoomError);
  applyChessCommand(club, "white", parseChessCommand({
    action: "move", roomId: id, version: 9, move: { from: "b7", to: "a8", promotion: "n" },
  }), now + 9);
  const room = chessRoomView(club, "black", 10, now + 9, id).room!;
  assert.equal(chessPosition(room.moves).get("a8")?.type, "n");
});

test("Chess handles agreed draws, inactive players and expiration of idle waiting tables", () => {
  const { club, now, id } = fixture();
  const expired = now + WAITING_ROOM_TIMEOUT_MS;
  assert.deepEqual(chessRoomView(club, "viewer", 1, expired).open, []);
  assert.throws(() => applyChessCommand(club, "black", { action: "join", roomId: id }, expired), { status: 404 });

  const newId = applyChessCommand(club, "white", { action: "create" }, expired)!;
  applyChessCommand(club, "black", { action: "join", roomId: newId }, expired);
  applyChessCommand(club, "white", parseChessCommand({ action: "offer-draw", roomId: newId, version: 1 }), expired + 1);
  assert.throws(() => applyChessCommand(club, "white", { action: "accept-draw", roomId: newId, version: 2 }, expired + 2), { status: 409 });
  applyChessCommand(club, "black", { action: "accept-draw", roomId: newId, version: 2 }, expired + 2);
  assert.deepEqual(chessRoomView(club, "white", 2, expired + 2).room?.result, { reason: "agreement", winner: null });

  const fresh = applyChessCommand(club, "white", { action: "create" }, expired + 3)!;
  applyChessCommand(club, "black", { action: "join", roomId: fresh }, expired + 4);
  dropMemberFromGames(club, "white", false, expired + 5);
  assert.deepEqual(chessRoomView(club, "black", 3, expired + 5).room?.result, { reason: "unavailable", winner: null });
});

test("Chess practice bot plays legal moves and finds an immediate mate without changing its input", () => {
  const start = chessPosition([]);
  const first = chooseChessBotMove(start)!;
  assert.deepEqual(start.history(), []);
  assert.doesNotThrow(() => start.move(first));
  const position = new Chess("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1");
  const mate = chooseChessBotMove(position)!;
  position.move(mate);
  assert.equal(position.isCheckmate(), true);
  assert.equal(chooseChessBotMove(position), undefined);
});
