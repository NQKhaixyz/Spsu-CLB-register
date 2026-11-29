import assert from "node:assert/strict";
import test from "node:test";
import { cityMotion, type CityRoomView } from "../lib/nhip-pho-motion";

const player = (id: string, position: number, cash = 1800) => ({ id, name: id, position, cash });
const frame = (fields: Partial<CityRoomView> = {}): CityRoomView => ({
  id: "AAAAAA",
  host: "host",
  seats: 3,
  players: [player("host", 0), player("guest", 0)],
  holdings: {},
  phase: { kind: "roll" },
  turn: 0,
  round: 1,
  version: 10,
  updatedAt: 1000,
  deadline: 65000,
  log: [],
  ...fields,
});

test("Nhịp Phố walks every dice step, including Cổng Phố, and shows the actual balance change", () => {
  const before = frame({ players: [player("host", 22), player("guest", 5)] });
  const after = frame({ version: 11, players: [player("host", 2, 1960), player("guest", 5)],
    phase: { kind: "card", deck: "news" }, dice: [2, 2] });
  assert.deepEqual(cityMotion(before, after), {
    kind: "roll", seat: 0, steps: [23, 0, 1, 2], dice: [2, 2], money: [{ seat: 0, amount: 160, tile: 2 }], destination: 2,
  });
});

test("Nhịp Phố does not confuse identical consecutive dice throws or version-only changes", () => {
  const priorRoll = frame({ players: [player("host", 3), player("guest", 0)], phase: { kind: "end" }, dice: [1, 2] });
  const newTurn = frame({ version: 11, turn: 1, players: priorRoll.players });
  const newRoll = frame({ version: 12, turn: 1, dice: [1, 2], phase: { kind: "buy", tile: 3 },
    players: [player("host", 3), player("guest", 3)] });
  assert.equal(cityMotion(priorRoll, newTurn), undefined);
  assert.equal(cityMotion(newTurn, newRoll)?.kind, "roll");
  assert.equal(cityMotion(newTurn, newRoll)?.seat, 1);
  assert.deepEqual(cityMotion(newTurn, newRoll)?.steps, [1, 2, 3]);
  assert.equal(cityMotion(newRoll, { ...newRoll, version: 13, updatedAt: 2000 }), undefined);
});

test("Nhịp Phố gives a revealed move card its own forward route and does not replay the card", () => {
  const before = frame({ players: [player("host", 20), player("guest", 0)], phase: { kind: "card", deck: "news" },
    dice: [1, 2] });
  const drawn = { deck: "news", index: 2, player: "host" } as const;
  const after = frame({ version: 11, drawn, phase: { kind: "buy", tile: 4 },
    players: [player("host", 4, 1960), player("guest", 0)] });
  assert.deepEqual(cityMotion(before, after), {
    kind: "card", seat: 0, steps: [21, 22, 23, 0, 1, 2, 3, 4], drawn, money: [{ seat: 0, amount: 160, tile: 4 }], destination: 4,
  });
  const purchased = { ...after, version: 12, players: [player("host", 4, 1765), player("guest", 0)] };
  assert.deepEqual(cityMotion(after, purchased), {
    kind: "change", seat: 0, steps: [], money: [{ seat: 0, amount: -195, tile: 4 }], destination: 4,
  });
});

test("Nhịp Phố shows a known card after a skipped poll without inventing its starting tile", () => {
  const before = frame({ phase: { kind: "end" }, dice: [2, 2] });
  const drawn = { deck: "neighbors", index: 2, player: "guest" } as const;
  const after = frame({ version: 13, turn: 1, players: [player("host", 0), player("guest", 12, 1845)],
    phase: { kind: "end" }, dice: [4, 4], drawn });
  assert.deepEqual(cityMotion(before, after), {
    kind: "card", seat: 1, steps: [], drawn, money: [{ seat: 1, amount: 45, tile: 12 }], destination: 12,
  });
  const staleFinish = { ...after, version: 14, round: 2, phase: { kind: "finished" } as const };
  assert.equal(cityMotion(after, staleFinish), undefined);
});

test("Nhịp Phố attributes deltas to matching IDs after seat changes and ignores new balances", () => {
  const before = frame({ phase: { kind: "end" }, players: [player("host", 3, 1800), player("guest", 8, 2000)] });
  const after = frame({ version: 12, turn: 1, phase: { kind: "end" }, dice: [1, 2],
    players: [player("guest", 12, 2020), player("host", 3, 1780), player("newcomer", 0, 1800)] });
  assert.deepEqual(cityMotion(before, after), {
    kind: "change", seat: 1, steps: [],
    money: [{ seat: 0, amount: 20, tile: 12 }, { seat: 1, amount: -20, tile: 3 }], destination: 3,
  });
});

test("Nhịp Phố keeps room start, roster-only updates, stale frames and other rooms quiet", () => {
  const before = frame({ phase: { kind: "waiting" }, players: [player("host", 0)] });
  const joined = frame({ version: 11, phase: { kind: "waiting" } });
  const started = frame({ version: 12 });
  const rolled = frame({ version: 13, phase: { kind: "end" }, dice: [3, 3], players: [player("host", 6, 1735), player("guest", 0)] });
  assert.equal(cityMotion(before, joined), undefined);
  assert.equal(cityMotion(joined, started), undefined);
  assert.equal(cityMotion(rolled, started), undefined);
  assert.equal(cityMotion(started, { ...rolled, id: "BBBBBB" }), undefined);
});
