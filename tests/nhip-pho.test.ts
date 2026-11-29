import assert from "node:assert/strict";
import test from "node:test";
import {
  applyCityCommand, cityAuctionMin, cityNeedsTick, cityRank, cityRent, citySellPrice,
  cityView, parseCityCommand, tickCityRoom, type CityRoom, type CityState,
} from "../lib/nhip-pho";
import { cityBoard, cityCards, cityIsProperty, cityRounds, citySalary, cityStartingCash } from "../lib/nhip-pho-board";

type Command = Parameters<typeof applyCityCommand>[2];
type Move = Omit<Extract<Command, { version: number }>, "id" | "version">;
const host = { id: "host", name: "Người mở phòng" };
const guest = { id: "guest", name: "Bạn cùng Đội" };
const visitor = { id: "visitor", name: "Người xem sảnh" };
const startTime = 1_800_000_000_000;
const phaseIs = (room: CityRoom, kind: CityRoom["phase"]["kind"]) => assert.equal(room.phase.kind, kind);

function fixtures() {
  const state: CityState = { rooms: [] };
  const available = new Set([host.id, guest.id, visitor.id]);
  let now = startTime;
  const run = (member: typeof host, command: Command, draw?: (maximum: number) => number) =>
    applyCityCommand(state, member, command, available, now++, draw);
  const create = (solo = false, seats: 2 | 3 | 4 = 2, member = host) => {
    run(member, { kind: "create", seats, solo }, () => 0);
    return state.rooms[0];
  };
  const view = (member = host) => cityView(state, member.id, now);
  const join = (member = guest) => run(member, { kind: "join", id: state.rooms[0].id });
  const move = (member: typeof host, action: Move, options: { version?: number; dice?: [number, number] } = {}) => {
    const room = state.rooms[0];
    const dice = options.dice?.map(face => face - 1);
    run(member, { ...action, id: room.id, version: options.version ?? room.version }, dice ? () => dice.shift()! : undefined);
  };
  const begin = () => {
    const room = create();
    join();
    move(host, { kind: "start" });
    return room;
  };
  const tick = (time: number, draw?: (maximum: number) => number) => {
    now = time;
    tickCityRoom(state.rooms[0], available, now, draw);
  };
  return { create, begin, join, move, run, state, tick, view, available };
}

test("Nhịp Phố only lists open rooms to outsiders and enforces capacity and turn ownership", () => {
  const { create, join, move, view } = fixtures();
  const room = create();
  assert.equal(parseCityCommand({ kind: "join", id: room.id }).kind, "join");
  assert.throws(() => parseCityCommand({ kind: "join", id: "OOOOOO" }), /Mã phòng/);
  assert.deepEqual(view(visitor).open, [{ id: room.id, host: host.name, count: 1, seats: 2 }]);
  assert.equal(view(visitor).room, null);
  assert.throws(() => move(host, { kind: "start" }), /ít nhất 2/);
  join();
  join();
  assert.equal(room.players.length, 2);
  assert.throws(() => join(visitor), /đã đầy/);
  assert.throws(() => move(guest, { kind: "start" }), /Chủ phòng/);
  move(host, { kind: "start" });
  assert.equal(view(visitor).open.length, 0);
  assert.throws(() => move(visitor, { kind: "roll" }), /không ở trong phòng/);
  assert.throws(() => move(guest, { kind: "roll" }), /Chưa đến lượt/);
  const beforeRoll = room.version;
  move(host, { kind: "roll" }, { dice: [1, 2] });
  assert.deepEqual(room.dice, [1, 2]);
  assert.equal(room.players[0].position, 3);
  phaseIs(room, "buy");
  assert.throws(() => move(host, { kind: "roll" }, { version: beforeRoll }), /vừa thay đổi/);
});

test("Nhịp Phố excludes member records and hidden decks from room views", () => {
  const { create, join, view } = fixtures();
  const privateMember = { ...host, userId: "private-id", studentId: "private-student-number", email: "private@example.com" };
  const room = create(false, 2, privateMember);
  join();
  room.decks.news = [4, 1, 6];
  room.decks.neighbors = [7, 6, 3];
  const visible = view(guest).room!;
  assert.deepEqual(visible.players[0], { ...host, cash: cityStartingCash, position: 0 });
  assert.ok(!Object.hasOwn(visible, "decks"));
  assert.ok(!Object.hasOwn(visible, "drawn"));
});

test("Sealed bids accept another player's concurrent submission and charge the winner once", () => {
  const { begin, move, view } = fixtures();
  const room = begin();
  move(host, { kind: "roll" }, { dice: [1, 2] });
  move(host, { kind: "decline" });
  phaseIs(room, "auction");
  const version = room.version, deadline = room.deadline;
  const space = cityBoard[3];
  assert.ok(cityIsProperty(space));
  const min = cityAuctionMin(space);
  assert.throws(() => move(host, { kind: "bid", tile: 3, amount: min - 1 }), /Giá cần đạt/);
  move(host, { kind: "bid", tile: 3, amount: min });
  const mine = view(host).room?.phase, other = view(guest).room?.phase;
  assert.deepEqual(mine, { kind: "auction", tile: 3, submitted: 1, myBid: min });
  assert.deepEqual(other, { kind: "auction", tile: 3, submitted: 1, myBid: undefined });
  assert.equal(room.deadline, deadline);
  assert.equal(room.players[0].cash, cityStartingCash);
  assert.throws(() => move(host, { kind: "bid", tile: 3, amount: min + 50 }), /đã gửi giá/);
  move(guest, { kind: "bid", tile: 3, amount: min + 1 }, { version });
  phaseIs(room, "end");
  assert.deepEqual(room.holdings[3], { owner: guest.id, level: 0 });
  assert.equal(room.players[0].cash, cityStartingCash);
  assert.equal(room.players[1].cash, cityStartingCash - min - 1);
  assert.throws(() => move(guest, { kind: "bid", tile: 3, amount: min + 1 }, { version }), /vừa thay đổi/);
});

test("A sealed auction closes at its original deadline using the bids already submitted", () => {
  const { begin, move, tick, available } = fixtures();
  const room = begin();
  move(host, { kind: "roll" }, { dice: [2, 2] });
  move(host, { kind: "decline" });
  move(guest, { kind: "bid", amount: 105, tile: 4 });
  const deadline = room.deadline;
  assert.equal(cityNeedsTick(room, available, deadline - 1), false);
  tick(deadline - 1);
  phaseIs(room, "auction");
  assert.equal(cityNeedsTick(room, available, deadline), true);
  tick(deadline);
  phaseIs(room, "end");
  assert.equal(room.holdings[4].owner, guest.id);
  assert.equal(room.players[1].cash, cityStartingCash - 105);
});

test("An expired roll can reveal an original card and charges crossing salary once", () => {
  const { begin, move, view, tick } = fixtures();
  const room = begin();
  room.players[0].position = 22;
  room.decks.news = [2];
  const rollAt = room.deadline;
  tick(rollAt, () => 1);
  phaseIs(room, "card");
  assert.equal(room.players[0].position, 2);
  assert.equal(room.players[0].cash, cityStartingCash + citySalary);
  assert.equal(view(guest).room?.drawn, undefined);
  move(host, { kind: "reveal" });
  assert.deepEqual(view(guest).room?.drawn, { deck: "news", index: 2, player: host.id });
  assert.equal(cityCards.news[2].effect.kind, "move");
  assert.equal(room.players[0].position, 4);
  assert.equal(room.players[0].cash, cityStartingCash + citySalary);
  assert.deepEqual(room.phase, { kind: "buy", tile: 4 });
});

test("Rent debt settles once from a legitimate property sale and never permits a negative balance", () => {
  const { begin, move } = fixtures();
  const room = begin();
  room.players[0].cash = 10;
  room.players[0].position = 2;
  room.holdings[1] = { owner: host.id, level: 0 };
  room.holdings[4] = { owner: guest.id, level: 0 };
  room.holdings[16] = { owner: guest.id, level: 0 };
  const rent = cityRent(room, 4), sale = citySellPrice(room, 1);
  assert.equal(rent, 64);
  move(host, { kind: "roll" }, { dice: [1, 1] });
  assert.deepEqual(room.phase, { kind: "debt", amount: rent, owner: guest.id });
  assert.equal(room.players[0].cash, 10);
  assert.throws(() => move(host, { kind: "end" }), /chưa dùng được/);
  assert.throws(() => move(host, { kind: "sell", tile: 4 }), /tài sản của mình/);
  move(host, { kind: "sell", tile: 1 });
  assert.equal(room.holdings[1], undefined);
  assert.equal(room.players[0].cash, 10 + sale - rent);
  assert.equal(room.players[1].cash, cityStartingCash + rent);
  phaseIs(room, "end");
  move(host, { kind: "end" });
  assert.equal(room.turn, 1);
  assert.equal(room.round, 1);
});

test("Debt timeout gives the creditor the remaining balance and ends a two-seat game", () => {
  const { begin, move, tick, view } = fixtures();
  const room = begin();
  room.players[0].cash = 12;
  room.players[0].position = 2;
  room.holdings[4] = { owner: guest.id, level: 0 };
  move(host, { kind: "roll" }, { dice: [1, 1] });
  phaseIs(room, "debt");
  tick(room.deadline);
  phaseIs(room, "finished");
  assert.equal(room.players[0].cash, 0);
  assert.ok(room.players[0].out);
  assert.equal(room.players[1].cash, cityStartingCash + 12);
  assert.deepEqual(cityRank(room).map(row => row.id), [guest.id, host.id]);
  move(host, { kind: "leave" });
  assert.equal(view(host).room, null);
  assert.deepEqual(cityRank(view(guest).room!).map(row => row.id), [guest.id, host.id]);
});

test("Upgrading changes the posted rent and a sale offer preserves the improvement", () => {
  const { begin, move } = fixtures();
  const room = begin();
  move(host, { kind: "roll" }, { dice: [2, 1] });
  move(host, { kind: "buy" });
  const space = cityBoard[3];
  assert.equal(space.kind, "lot");
  if (space.kind !== "lot") throw new Error("Fixture needs an upgradeable lot");
  move(host, { kind: "upgrade", tile: 3 });
  assert.equal(cityRent(room, 3), space.rent * 3);
  assert.throws(() => move(host, { kind: "upgrade", tile: 3 }), /còn nâng cấp/);
  move(host, { kind: "offer", tile: 3, target: guest.id, amount: 210 });
  phaseIs(room, "offer");
  assert.throws(() => move(host, { kind: "answer", accept: true }), /người nhận/);
  move(guest, { kind: "answer", accept: true });
  phaseIs(room, "end");
  assert.deepEqual(room.holdings[3], { owner: guest.id, level: 1 });
  assert.equal(room.players[0].cash, cityStartingCash - space.price - space.upgrade + 210);
  assert.equal(room.players[1].cash, cityStartingCash - 210);
});

test("A full solo game advances the bot, settles all phases and finishes after the final round", () => {
  const { create, tick, view } = fixtures();
  const room = create(true);
  assert.equal(room.players.length, 2);
  assert.ok(room.players[1].bot);
  let random = 12_345;
  const draw = (maximum: number) => {
    random = (random * 16_807) % 2_147_483_647;
    return random % maximum;
  };
  let sawBotTurn = false, sawCard = false, sawAuction = false;
  for (let step = 0; step < 250 && room.phase.kind !== "finished"; step++) {
    sawBotTurn ||= room.turn === 1;
    sawCard ||= room.phase.kind === "card";
    sawAuction ||= room.phase.kind === "auction";
    assert.ok(room.players.every(player => player.cash >= 0));
    tick(room.deadline, draw);
  }
  phaseIs(room, "finished");
  assert.equal(room.round, cityRounds + 1);
  assert.ok(sawBotTurn && sawCard && sawAuction);
  const result = view().room!;
  const rank = cityRank(result);
  assert.equal(rank.length, 2);
  assert.ok(rank[0].total >= rank[1].total);
  assert.ok(result.log[0].startsWith(rank[0].name));
});
