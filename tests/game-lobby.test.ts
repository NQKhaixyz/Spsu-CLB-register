import assert from "node:assert/strict";
import test from "node:test";
import { createClub } from "../lib/club";
import { drawGameLobbyHammer, gameLobbySurprise, gameLobbyView } from "../lib/game-lobby";
import { applyLobbyHammer } from "../lib/games";
import { WAITING_ROOM_TIMEOUT_MS } from "../lib/game-room-timeout";
import { applyMysteryCommand, type MysteryRoom } from "../lib/mystery-box";
import type { CityRoom } from "../lib/nhip-pho";

test("The lobby surprise shows a single name initial to one member for the day", async () => {
  const club = createClub("surprise-owner");
  const people = [
    { id: "first", name: "Đỗ Minh Nguyên", active: true, userId: "account-first" },
    { id: "last", name: "Lê Thu Quỳnh", active: true, userId: "account-last" },
    { id: "paused", name: "Phạm Bảo Vy", active: false, userId: "account-paused" },
    { id: "unregistered", name: "Hồ Bá Khoa", active: true },
    { id: "test", name: "Tester", active: true, userId: "native:test-member" },
  ];
  club.members = people.map(person => ({ ...person, studentId: person.id, role: "member", joined: "2026-12-01",
    extraDuties: false, availability: [] }));
  club.testAccountsDisabled = true;
  const now = Date.parse("2026-12-22T00:10:00+07:00");
  const before = JSON.stringify(club);
  const notices = await Promise.all(people.map(({ id }) => gameLobbySurprise(club, id, now)));
  assert.equal(notices.filter(Boolean).length, 1);
  const target = notices.findIndex(Boolean);
  const initial = notices[target]?.initial;
  assert.ok(initial && (target === 0 ? ["L", "Q"] : ["Đ", "N"]).includes(initial));
  assert.deepEqual(notices[target], { day: "2026-12-22", initial });
  assert.deepEqual(await gameLobbySurprise(club, people[target].id, now + 5_000), notices[target]);
  assert.equal(JSON.stringify(club), before);
  const draw = await drawGameLobbyHammer(club, people[target].id, now);
  assert.equal(draw?.actorId, people[target === 0 ? 1 : 0].id);
  assert.ok(draw);
  const settled = applyLobbyHammer(club, draw, now, 25);
  assert.ok(settled?.takenCents);
  assert.deepEqual(await gameLobbySurprise(club, draw.targetId, now), settled);
  assert.equal(await gameLobbySurprise(club, draw.actorId, now), undefined);
});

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
    { ...cityRoom("WAIT22", "host"), stake: 150 },
    { ...cityRoom("PLAY22", "guest", "roll"), stake: 250 },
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
    { id: "WAIT22", game: "nhip-pho", name: "Host", status: "waiting", count: 1, capacity: 2, member: false, stake: 150, meta: "Mã WAIT22" },
    { id: "waiting-xo", game: "xo", name: "Viewer", status: "waiting", count: 1, capacity: 2, member: true, stake: 34, meta: "3 × 3" },
  ]);
  const other = gameLobbyView(club, "guest", 5, now);
  assert.ok(other.rooms.some(room => room.id === "PLAY22" && room.member && room.status === "playing"));
  assert.ok(other.rooms.some(room => room.id === "WAIT22" && !room.member && room.status === "waiting"));
  assert.ok(!other.rooms.some(room => room.id === "STALE2"));
  assert.ok(other.rooms.some(room => room.id === "playing-xo" && room.member && room.count === 2));

  // A previously initialized Baccarat table is kept out of the playable lobby.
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
  assert.ok(!withBaccarat.rooms.some(room => room.id === "salon-prive"));
  const guestBaccarat = gameLobbyView(club, "guest", 7, now);
  assert.ok(!guestBaccarat.rooms.some(room => room.id === "salon-prive"));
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
