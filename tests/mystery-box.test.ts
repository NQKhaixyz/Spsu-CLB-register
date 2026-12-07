import assert from "node:assert/strict";
import test from "node:test";
import { WAITING_ROOM_TIMEOUT_MS } from "../lib/game-room-timeout";
import {
  applyMysteryCommand, isMysteryBot, MYSTERY_BOT_PAYOUT_PERCENT, MYSTERY_BOT_TURN_MS,
  MYSTERY_ROOM_CAPACITY, MYSTERY_TILE_COUNT, MYSTERY_TURN_MS, mysteryNeedsTick,
  mysteryRoomPotCents, mysteryView, parseMysteryCommand, removeMysteryMember, tickMysteryRooms,
  type MysteryCommand, type MysteryOptions, type MysteryRoom,
} from "../lib/mystery-box";

function fixture({ traps = 1, bots = 0, people = ["a", "b", "c", "d", "e", "f", "g"], random = [] as number[] } = {}) {
  const rooms: MysteryRoom[] = [];
  const members = new Set(people);
  const transactions: string[] = [];
  const options: MysteryOptions = {
    now: 5000,
    activeMemberIds: members,
    random: () => random.shift() ?? 0,
    funds: {
      start(room) {
        assert.equal(room.status, "waiting");
        transactions.push("start");
      },
      finish(room, winner) {
        assert.equal(room.status, "finished");
        assert.equal(room.turnDeadline, undefined);
        transactions.push(winner ?? "refund");
      },
    },
  };
  const create = parseMysteryCommand({
    kind: "create", requestId: crypto.randomUUID(), traps, stake: 250, ...(bots ? { bots } : {}),
  });
  applyMysteryCommand(rooms, people[0], create, options);
  const room = rooms[0];
  const action = (kind: string, extra: Record<string, unknown> = {}) =>
    parseMysteryCommand({ kind, requestId: crypto.randomUUID(), roomId: room.id, version: room.version, ...extra });
  const run = (member: string, command: MysteryCommand) => applyMysteryCommand(rooms, member, command, options);
  const start = (seats: string[]) => {
    for (const member of seats.slice(1)) run(member, action("join"));
    for (const member of seats) run(member, action("ready", { ready: true }));
    run(seats[0], action("start"));
  };
  return { rooms, room, options, members, transactions, action, run, start };
}

test("A mystery draw is chosen at the server and unsupported or malformed commands are rejected", () => {
  const ids = { requestId: crypto.randomUUID(), roomId: crypto.randomUUID() };
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "draw", version: 0, tile: 0 }), /ngẫu nhiên/);
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "ready", version: 0, ready: "true" }), /sẵn sàng/);
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "draw", version: -1 }), /phiên bản/);
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "create", stake: 1.5, traps: 1 }), /mức cược/);
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "create", stake: 10, traps: 12 }), /ô rủi ro/);
  assert.deepEqual(parseMysteryCommand({ ...ids, kind: "create", stake: 10, traps: 11 }), {
    kind: "create", requestId: ids.requestId, traps: 11, stake: 10,
  });
  assert.equal(parseMysteryCommand({ ...ids, kind: "draw", version: 4 }).kind, "draw");
});

test("A room can be configured with up to eleven trap chambers out of twelve", () => {
  const f = fixture({ traps: 11 });
  f.start(["a", "b"]);
  assert.equal(f.room.traps, 11);
  assert.equal(f.room.trapTiles.length, 11);
  assert.equal(new Set(f.room.trapTiles).size, 11);
  assert.ok(f.room.trapTiles.every(tile => tile >= 0 && tile < MYSTERY_TILE_COUNT));
});

test("The host cannot start alone, without each confirmation, or exceed six human seats", () => {
  const f = fixture({ traps: 6 });
  assert.equal(f.room.seats[0].ready, false);
  assert.throws(() => f.run("a", f.action("start")), /hai người/);
  const stale = f.action("join");
  f.run("b", f.action("join"));
  assert.throws(() => f.run("c", stale), /vừa thay đổi/);
  for (const member of ["c", "d", "e", "f"]) f.run(member, f.action("join"));
  assert.equal(f.room.seats.length, MYSTERY_ROOM_CAPACITY);
  assert.equal(mysteryView(f.rooms, "g", f.options.now).open.length, 0);
  assert.throws(() => f.run("g", f.action("join")), /phòng đã đầy/i);
  for (const seat of f.room.seats.slice(1)) f.run(seat.memberId, f.action("ready", { ready: true }));
  assert.throws(() => f.run("b", f.action("start")), /trưởng phòng/);
  assert.throws(() => f.run("a", f.action("start")), /sẵn sàng/);
  assert.deepEqual(f.transactions, []);
  f.run("a", f.action("ready", { ready: true }));
  const start = f.action("start");
  f.run("a", start);
  f.run("a", start);
  assert.deepEqual(f.transactions, ["start"]);
  assert.equal(new Set(f.room.trapTiles).size, 6);
  assert.equal(f.room.turnDeadline, f.options.now + MYSTERY_TURN_MS);
});

test("Draws sample unopened tiles, settle one winner, and never expose unrevealed positions", () => {
  const f = fixture({ random: [0, 0, 1, 0] });
  f.start(["a", "b"]);
  const view = mysteryView(f.rooms, "a", f.options.now);
  assert.ok(view.room);
  assert.equal("trapTiles" in view.room, false);
  assert.equal("receipts" in view.room, false);
  assert.equal("departed" in view.room.seats[0], false);
  assert.deepEqual(mysteryView(f.rooms, "c", f.options.now), { open: [], room: null });
  assert.throws(() => f.run("b", f.action("draw")), /Chưa đến lượt/);
  f.run("a", f.action("draw"));
  assert.deepEqual(f.room.revealed, [{ tile: 1, trap: false, memberId: "a" }]);
  assert.equal(f.room.turnMemberId, "a");
  assert.equal(f.room.turnShots, 1);
  f.run("a", f.action("pass"));
  assert.equal(f.room.turnMemberId, "b");
  assert.equal(f.room.turnShots, 0);
  const finalDraw = f.action("draw");
  f.run("b", finalDraw);
  assert.equal(f.room.status, "finished");
  assert.equal(f.room.winnerId, "a");
  assert.deepEqual(f.room.revealed, [{ tile: 1, trap: false, memberId: "a" }, { tile: 0, trap: true, memberId: "b" }]);
  assert.deepEqual(f.room.trapTiles, []);
  const settledVersion = f.room.version;
  f.run("b", finalDraw);
  assert.equal(f.room.version, settledVersion);
  assert.deepEqual(f.transactions, ["start", "a"]);
  f.run("b", f.action("leave"));
  assert.equal(mysteryView(f.rooms, "b", f.options.now).room, null);
  assert.deepEqual(f.transactions, ["start", "a"]);
});

test("After the last trap is found a new board retains the final visible reveal", () => {
  const f = fixture({ random: [0, 0, 0, 5, 5] });
  f.start(["a", "b", "c"]);
  f.run("a", f.action("draw"));
  assert.equal(f.room.seats[0].status, "trap");
  assert.equal(f.room.board, 2);
  assert.deepEqual(f.room.lastReveal, { board: 1, tile: 0, trap: true, memberId: "a" });
  assert.deepEqual(f.room.revealed, []);
  assert.deepEqual(f.room.trapTiles, [5]);
  f.run("b", f.action("draw"));
  assert.equal(f.room.winnerId, "c");
  assert.deepEqual(f.transactions, ["start", "c"]);
});

test("Timeout preserves the turn deadline and does not choose for an inactive player", () => {
  const f = fixture();
  f.start(["a", "b", "c"]);
  f.options.now += MYSTERY_TURN_MS - 1;
  assert.equal(mysteryNeedsTick(f.rooms, f.members, f.options.now), false);
  f.options.now++;
  assert.throws(() => f.run("a", f.action("draw")), /hết giờ/);
  assert.equal(mysteryNeedsTick(f.rooms, f.members, f.options.now), true);
  assert.equal(tickMysteryRooms(f.rooms, f.options), true);
  assert.equal(f.room.turnMemberId, "b");
  assert.equal(f.room.seats[0].status, "forfeit");
  assert.deepEqual(f.room.revealed, []);
  assert.equal(f.room.turnDeadline, f.options.now + MYSTERY_TURN_MS);
  assert.equal(tickMysteryRooms(f.rooms, f.options), false);
  f.members.delete("b");
  assert.equal(tickMysteryRooms(f.rooms, f.options), true);
  assert.equal(f.room.winnerId, "c");
  assert.deepEqual(f.transactions, ["start", "c"]);
});

test("Deletion refunds once and clears all room references, while a waiting expiry holds nothing", () => {
  const f = fixture();
  f.start(["a", "b", "c"]);
  assert.equal(removeMysteryMember(f.rooms, "b", f.options, true), true);
  assert.deepEqual(f.rooms, []);
  assert.equal(removeMysteryMember(f.rooms, "b", f.options, true), false);
  assert.deepEqual(f.transactions, ["start", "refund"]);

  const waiting = fixture();
  waiting.options.now += WAITING_ROOM_TIMEOUT_MS;
  assert.deepEqual(mysteryView(waiting.rooms, "b", waiting.options.now), { open: [], room: null });
  assert.throws(() => waiting.run("b", waiting.action("join")), /hết hạn/);
  assert.equal(tickMysteryRooms(waiting.rooms, waiting.options), true);
  assert.equal(waiting.room.finishReason, "expired");
  assert.deepEqual(waiting.transactions, []);
});

test("Each board uses server-side selection and never reveals more than twelve distinct tiles", () => {
  const f = fixture({ random: [0, 11] });
  f.start(["a", "b"]);
  for (let turn = 0; turn < MYSTERY_TILE_COUNT; turn++) {
    const actor = turn % 2 ? "b" : "a";
    f.run(actor, f.action("draw"));
    if (f.room.status === "playing") f.run(actor, f.action("pass"));
  }
  assert.equal(new Set(f.room.revealed.map(row => row.tile)).size, MYSTERY_TILE_COUNT);
  assert.deepEqual(f.room.revealed.filter(row => row.trap).map(row => row.tile), [11]);
  assert.equal(f.room.winnerId, "a");
  assert.deepEqual(f.transactions, ["start", "a"]);
});

test("Multi-shot turns require at least one shot before passing, allow consecutive safe pulls, and auto-pass on timeout after >= 1 shot", () => {
  const ids = { requestId: crypto.randomUUID(), roomId: crypto.randomUUID() };
  assert.equal(parseMysteryCommand({ ...ids, kind: "pass", version: 0 }).kind, "pass");

  const f = fixture({ traps: 1, random: [0, 11, 0, 0, 0] });
  f.start(["a", "b"]);
  assert.equal(f.room.turnMemberId, "a");
  assert.equal(f.room.turnShots, 0);
  assert.throws(() => f.run("a", f.action("pass")), /tối thiểu 1 lần/);

  // Take 3 consecutive safe draws in one turn; turn stays on "a" and deadline refreshes.
  f.options.now += 10_000;
  f.run("a", f.action("draw"));
  assert.equal(f.room.turnMemberId, "a");
  assert.equal(f.room.turnShots, 1);
  assert.equal(f.room.turnDeadline, f.options.now + MYSTERY_TURN_MS);

  f.options.now += 10_000;
  f.run("a", f.action("draw"));
  assert.equal(f.room.turnMemberId, "a");
  assert.equal(f.room.turnShots, 2);

  f.options.now += 10_000;
  f.run("a", f.action("draw"));
  assert.equal(f.room.turnMemberId, "a");
  assert.equal(f.room.turnShots, 3);
  assert.equal(mysteryView(f.rooms, "a", f.options.now).room?.turnShots, 3);

  // Explicit pass hands turn to "b" and resets turnShots to 0.
  f.run("a", f.action("pass"));
  assert.equal(f.room.turnMemberId, "b");
  assert.equal(f.room.turnShots, 0);

  // "b" takes 1 safe shot and lets the turn timer expire -> auto-passes cleanly to "a" without forfeiting "b".
  f.run("b", f.action("draw"));
  assert.equal(f.room.turnMemberId, "b");
  assert.equal(f.room.turnShots, 1);
  f.options.now += MYSTERY_TURN_MS;
  assert.equal(tickMysteryRooms(f.rooms, f.options), true);
  assert.equal(f.room.status, "playing");
  assert.equal(f.room.seats[1].status, "live");
  assert.equal(f.room.turnMemberId, "a");
  assert.equal(f.room.turnShots, 0);
});

test("Bot pot calculation, create with bots, addBot/removeBot, solo start, bot draw ticks, and fast bot-only finish", () => {
  assert.equal(MYSTERY_BOT_PAYOUT_PERCENT, 80);
  assert.equal(isMysteryBot("bot:1"), true);
  assert.equal(isMysteryBot("member-1"), false);
  assert.equal(mysteryRoomPotCents(100, [{}, { bot: true }]), 18_000);
  assert.equal(mysteryRoomPotCents(100, [{}, {}, { bot: true }, { bot: true }]), 36_000);
  assert.equal(mysteryRoomPotCents(1, [{}, { bot: true }]), 180);

  const ids = { requestId: crypto.randomUUID(), roomId: crypto.randomUUID() };
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "create", stake: 10, traps: 1, bots: 6 }), /máy/);
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "create", stake: 10, traps: 1, bots: -1 }), /máy/);
  assert.equal(parseMysteryCommand({ ...ids, kind: "addBot", version: 0 }).kind, "addBot");
  assert.equal(parseMysteryCommand({ ...ids, kind: "removeBot", version: 0 }).kind, "removeBot");

  // Create room with 2 ready bots; host can addBot/removeBot; bots survive activeMemberIds ticks.
  const f = fixture({ traps: 1, bots: 2, random: [1, 5, 0, 0, 0] });
  assert.equal(f.room.seats.length, 3);
  assert.equal(f.room.seats[1].bot, true);
  assert.equal(f.room.seats[1].ready, true);
  assert.ok(f.room.seats[1].botName);
  assert.equal(mysteryView(f.rooms, "b", f.options.now).open[0].bots, 2);
  assert.equal(tickMysteryRooms(f.rooms, f.options), false);

  f.run("a", f.action("addBot"));
  assert.equal(f.room.seats.length, 4);
  f.run("a", f.action("removeBot"));
  assert.equal(f.room.seats.length, 3);
  assert.throws(() => f.run("b", f.action("addBot")), /chưa vào phòng/i);

  // Solo human readies up and starts against 2 bots! First turn goes to bot:1 (random[0] = 1).
  f.run("a", f.action("ready", { ready: true }));
  f.run("a", f.action("start"));
  assert.equal(f.room.status, "playing");
  assert.equal(f.room.turnMemberId, "bot:1");
  assert.equal(f.room.turnDeadline, f.options.now + MYSTERY_BOT_TURN_MS);

  // Before bot deadline, tick does nothing; at bot deadline, bot:1 draws tile 0 (safe, since trap is 5) and passes to bot:2!
  f.options.now += MYSTERY_BOT_TURN_MS - 1;
  assert.equal(tickMysteryRooms(f.rooms, f.options), false);
  f.options.now += 1;
  assert.equal(tickMysteryRooms(f.rooms, f.options), true);
  assert.equal(f.room.lastReveal?.memberId, "bot:1");
  assert.equal(f.room.lastReveal?.trap, false);
  assert.equal(f.room.turnMemberId, "bot:2");
  assert.equal(f.room.turnDeadline, f.options.now + MYSTERY_BOT_TURN_MS);

  // Human leaves while 2 bots are still live -> fast bot-only finish immediately crowns 1 surviving bot!
  f.run("a", f.action("leave"));
  assert.equal(f.room.status, "finished");
  assert.ok(f.room.winnerId && isMysteryBot(f.room.winnerId));
  assert.equal(f.transactions.length, 2);
});
