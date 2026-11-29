import assert from "node:assert/strict";
import test from "node:test";
import { createClub } from "../lib/club";
import { gameLobbyView } from "../lib/game-lobby";
import type { CityRoom } from "../lib/nhip-pho";

test("Game lobby shows only joinable, visible live and still-open tables with the viewer's balance", () => {
  const club = createClub("owner-lobby");
  club.members = ["viewer", "host", "guest", "paused"].map(id => ({
    id, name: id.charAt(0).toUpperCase() + id.slice(1), studentId: id, role: "member",
    active: id !== "paused", joined: "2020-01-01", extraDuties: false, availability: [],
  }));
  const now = 100_000_000;
  const cityRoom = (id: string, host: string, phase: CityRoom["phase"]["kind"] = "waiting"): CityRoom => ({
    id, host, seats: 2, players: [{ id: host, name: "Host", cash: 1_500, position: 0 }],
    phase: phase === "roll" ? { kind: "roll" } : { kind: "waiting" }, turn: 0, round: 1, version: 0,
    updatedAt: now, deadline: now + 30_000, holdings: {}, decks: { news: [2], neighbors: [1] }, log: ["Private log"],
  });
  club.cityGame = { rooms: [
    cityRoom("WAIT22", "host"),
    cityRoom("PLAY22", "guest", "roll"),
    { ...cityRoom("STALE2", "host"), updatedAt: now - 25 * 60 * 60_000 },
  ] };
  club.games = {
    wallets: { viewer: { balanceCents: 123_400, version: 1, spins: [] } },
    rooms: [
      { id: "waiting-xo", hostId: "viewer", stake: 34, status: "waiting", moves: [], updatedAt: now },
      { id: "playing-xo", hostId: "guest", guestId: "host", stake: 34, status: "playing", moves: [3], updatedAt: now },
      { id: "closed-xo", hostId: "viewer", guestId: "host", stake: 34, status: "draw", moves: [3], updatedAt: now },
      { id: "paused-xo", hostId: "paused", stake: 34, status: "waiting", moves: [], updatedAt: now },
    ],
    blackjackRooms: [
      { id: "playing-blackjack", creatorId: "host", hostId: "host", round: 3, state: "playing",
        seats: [{ memberId: "host", stake: 500 }, { memberId: "paused", left: true }], turn: 0, updatedAt: now },
      { id: "between-blackjack-rounds", creatorId: "guest", hostId: "guest", round: 2, state: "finished",
        seats: [{ memberId: "guest" }, { memberId: "viewer" }], turn: 0, updatedAt: now },
    ],
  };
  const lobby = gameLobbyView(club, "viewer", 5, now);
  assert.equal(lobby.balanceCents, 123_400);
  assert.deepEqual(lobby.rooms, [
    { id: "WAIT22", game: "nhip-pho", name: "Host", status: "waiting", count: 1, capacity: 2, member: false },
    { id: "between-blackjack-rounds", game: "blackjack", name: "Guest", status: "waiting", count: 2, capacity: 6, member: true },
    { id: "playing-blackjack", game: "blackjack", name: "Host", status: "playing", count: 1, capacity: 6, member: false },
    { id: "waiting-xo", game: "xo", name: "Viewer", status: "waiting", count: 1, capacity: 2, member: true },
  ]);
  const other = gameLobbyView(club, "guest", 5, now);
  assert.ok(other.rooms.some(room => room.id === "PLAY22" && room.member && room.status === "playing"));
  assert.ok(other.rooms.some(room => room.id === "playing-xo" && room.member && room.count === 2));
});
