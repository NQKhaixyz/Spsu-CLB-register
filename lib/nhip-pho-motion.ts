import { cityBoard, cityCards } from "./nhip-pho-board";
import type { CityView } from "./nhip-pho";

export type CityRoomView = NonNullable<CityView["room"]>;
export type CityMotion = {
  kind: "roll" | "card" | "change";
  steps: number[];
  seat: number;
  dice?: [number, number];
  drawn?: NonNullable<CityRoomView["drawn"]>;
  money: { seat: number; amount: number; tile: number }[];
  destination: number;
};

function forwardSteps(from: number, distance: number) {
  return Array.from({ length: distance }, (_, step) => (from + step + 1) % cityBoard.length);
}

export function cityMotion(before: CityRoomView, after: CityRoomView): CityMotion | undefined {
  if (before.id !== after.id || after.version <= before.version || after.phase.kind === "waiting") return;
  const active = after.players[after.turn];
  const priorActive = before.players[before.turn];
  const initialSeats = new Map(before.players.map(player => [player.id, player]));
  const money = after.players.flatMap((player, seat) => {
    const prior = initialSeats.get(player.id);
    return prior && prior.cash !== player.cash ? [{ seat, amount: player.cash - prior.cash, tile: player.position }] : [];
  });
  const sameTurn = !!active && priorActive?.id === active.id && before.round === after.round;
  const drawn = after.drawn;
  const newCard = after.phase.kind !== "finished" && drawn && drawn.player === active?.id &&
    (!sameTurn || drawn.deck !== before.drawn?.deck || drawn.index !== before.drawn?.index || drawn.player !== before.drawn?.player);
  if (newCard) {
    const effect = cityCards[drawn.deck]?.[drawn.index]?.effect;
    if (effect) {
      const knownCardMove = sameTurn && before.phase.kind === "card" && before.phase.deck === drawn.deck &&
        effect.kind === "move" && effect.target === active.position;
      const distance = knownCardMove ? (active.position - priorActive.position + cityBoard.length) % cityBoard.length : 0;
      return { kind: "card", seat: after.turn, steps: forwardSteps(priorActive?.position ?? active.position, distance),
        drawn, money, destination: active.position };
    }
  }
  if (sameTurn && before.phase.kind === "roll" && after.phase.kind !== "finished" && !drawn && after.dice) {
    const distance = after.dice[0] + after.dice[1];
    if ((priorActive.position + distance) % cityBoard.length === active.position) {
      return { kind: "roll", seat: after.turn, steps: forwardSteps(priorActive.position, distance),
        dice: after.dice, money, destination: active.position };
    }
  }
  if (money.length) {
    const cue = money.find(item => item.seat === after.turn) ?? money[0];
    return { kind: "change", seat: cue.seat, steps: [], money, destination: cue.tile };
  }
}
