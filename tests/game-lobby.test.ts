import assert from "node:assert/strict";
import test from "node:test";
import { createClub } from "../lib/club";
import { gameLobbyView } from "../lib/game-lobby";
import { WAITING_ROOM_TIMEOUT_MS } from "../lib/game-room-timeout";
import { applyMysteryCommand, type MysteryRoom } from "../lib/mystery-box";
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
    { id: "WAIT22", game: "nhip-pho", name: "Host", status: "waiting", count: 1, capacity: 2, member: false, meta: "Mã WAIT22" },
    { id: "between-blackjack-rounds", game: "blackjack", name: "Guest", status: "waiting", count: 2, capacity: 6, member: true, meta: "Ván 2" },
    { id: "playing-blackjack", game: "blackjack", name: "Host", status: "playing", count: 1, capacity: 6, member: false, meta: "Ván 3" },
    { id: "waiting-xo", game: "xo", name: "Viewer", status: "waiting", count: 1, capacity: 2, member: true, stake: 34, meta: "3 × 3" },
  ]);
  const other = gameLobbyView(club, "guest", 5, now);
  assert.ok(other.rooms.some(room => room.id === "PLAY22" && room.member && room.status === "playing"));
  assert.ok(other.rooms.some(room => room.id === "playing-xo" && room.member && room.count === 2));

  // Wagered Phố Mèo rooms expose their stake while free rooms omit it
  club.cityGame.rooms.unshift(
    { ...cityRoom("WAGR22", "host"), stake: 150 },
    { ...cityRoom("WAGP22", "guest", "roll"), stake: 250 },
  );
  const wagerLobby = gameLobbyView(club, "viewer", 6, now);
  assert.equal(wagerLobby.rooms.find(room => room.id === "WAGR22")?.stake, 150);
  assert.equal(wagerLobby.rooms.find(room => room.id === "WAIT22")?.stake, undefined);
  const guestWagerLobby = gameLobbyView(club, "guest", 6, now);
  assert.equal(guestWagerLobby.rooms.find(room => room.id === "WAGP22")?.stake, 250);

  // Live 24/7 Baccarat table appears in lobby once initialized, showing active bettor count and membership
  club.games.baccaratTable = {
    shoeNumber: 1,
    cards: [],
    history: [],
    roundNumber: 12,
    phase: "betting",
    phaseStartedAt: now,
    phaseEndsAt: now + 20_000,
    bets: {
      viewer: {
        memberId: "viewer",
        name: "Viewer",
        bets: { player: 0, banker: 50, tie: 0, playerPair: 0, bankerPair: 0 },
        escrowedCents: 5_000,
        updatedAt: now,
      },
    },
    recentWinners: [],
  };
  const withBaccarat = gameLobbyView(club, "viewer", 7, now);
  assert.deepEqual(withBaccarat.rooms.find(room => room.game === "baccarat"), {
    id: "salon-prive",
    game: "baccarat",
    name: "Salon Privé 24/7",
    count: 1,
    capacity: 99,
    status: "playing",
    member: true,
    meta: "Ván #12 · Xoay tua 20s",
  });
  const guestBaccarat = gameLobbyView(club, "guest", 7, now);
  assert.equal(guestBaccarat.rooms.find(room => room.game === "baccarat")?.member, false);
});

test("Russian Roulette lobby lists waiting rooms to everyone and live rooms only to their players", () => {
  const club = createClub("roulette-lobby-owner");
  const memberIds = ["host", "guest", "viewer"];
  club.members = memberIds.map(id => ({
    id, name: id, studentId: id, role: "member", active: true, joined: "2020-01-01",
    extraDuties: false, availability: [],
  }));
  const mysteryRooms: MysteryRoom[] = [];
  club.games = { wallets: {}, rooms: [], mysteryRooms };
  const now = 100_000_000;
  const options = { now, activeMemberIds: new Set(memberIds), funds: { start() {}, finish() {} }, random: () => 0 };
  applyMysteryCommand(mysteryRooms, "host", { kind: "create", requestId: "create-roulette-test", traps: 2, stake: 20 }, options);
  const [room] = mysteryRooms;
  const expected = { id: room.id, game: "mystery-box", count: 1, capacity: 6, name: "host", status: "waiting", stake: 20, meta: "2 đạn ảo" };
  assert.deepEqual(gameLobbyView(club, "viewer", 0, now).rooms, [{ ...expected, member: false }]);
  assert.deepEqual(gameLobbyView(club, "host", 0, now).rooms, [{ ...expected, member: true }]);
  assert.deepEqual(gameLobbyView(club, "viewer", 0, now + WAITING_ROOM_TIMEOUT_MS - 1).rooms, [{ ...expected, member: false }]);
  assert.deepEqual(gameLobbyView(club, "viewer", 0, now + WAITING_ROOM_TIMEOUT_MS).rooms, []);

  applyMysteryCommand(mysteryRooms, "guest", {
    kind: "join", requestId: "join-roulette-test", roomId: room.id, version: room.version,
  }, options);
  for (const id of ["host", "guest"])
    applyMysteryCommand(mysteryRooms, id, {
      kind: "ready", requestId: "ready-roulette-" + id, roomId: room.id, version: room.version, ready: true,
    }, options);
  applyMysteryCommand(mysteryRooms, "host", {
    kind: "start", requestId: "start-roulette-test", roomId: room.id, version: room.version,
  }, options);

  assert.deepEqual(gameLobbyView(club, "viewer", 0, now).rooms, []);
  for (const id of ["host", "guest"])
    assert.deepEqual(gameLobbyView(club, id, 0, now).rooms, [
      { ...expected, count: 2, status: "playing", member: true },
    ]);
});
