import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMysteryCommand, MYSTERY_ROOM_CAPACITY, MYSTERY_TILE_COUNT, MYSTERY_TURN_MS, mysteryNeedsTick,
  mysteryView, parseMysteryCommand, removeMysteryMember, tickMysteryRooms,
  type MysteryCommand, type MysteryOptions, type MysteryRoom,
} from "../lib/mystery-box";

function fixture({ traps = 1, people = ["a", "b", "c", "d", "e", "f", "g"], random = [] as number[] } = {}) {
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
  const create = parseMysteryCommand({ kind: "create", requestId: crypto.randomUUID(), traps, stake: 250 });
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
  assert.throws(() => parseMysteryCommand({ ...ids, kind: "create", stake: 10, traps: 7 }), /ô rủi ro/);
  assert.equal(parseMysteryCommand({ ...ids, kind: "draw", version: 4 }).kind, "draw");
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
  waiting.options.now += 30 * 60_000;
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
    f.run(turn % 2 ? "b" : "a", f.action("draw"));
  }
  assert.equal(new Set(f.room.revealed.map(row => row.tile)).size, MYSTERY_TILE_COUNT);
  assert.deepEqual(f.room.revealed.filter(row => row.trap).map(row => row.tile), [11]);
  assert.equal(f.room.winnerId, "a");
  assert.deepEqual(f.transactions, ["start", "a"]);
});
