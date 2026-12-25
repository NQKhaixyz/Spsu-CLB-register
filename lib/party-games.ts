import type { Club } from "./club";
import { kitchenCards, kitchenCoolAmount, kitchenDrawLimit, kitchenHeatLimit, kitchenLaps, type KitchenCard } from "./cat-kitchen";
import { animalDuelBotMove, animalDuelCanPlay, animalDuelLiving, animalDuelMaxRounds, animalDuelMove, animalDuelRoundMs,
  animalDuelWinners, resolveAnimalDuelRound, startAnimalDuelRound, type AnimalDuelFighter, type AnimalDuelRound } from "./animal-duel";
import { secureGameIndex } from "./game-random";
import { wordChainFunds } from "./games";
import { isRetiredGame } from "./games-availability";
import { OCCUPIED_WAITING_ROOM_TIMEOUT_MS, updateWaitingRoomOccupancy, waitingRoomExpired, type WaitingRoomClock } from "./game-room-timeout";
import { drawMeoNoCard, meoNoCardDeck, meoNoCards, meoNoGoal, meoNoIsBurst, meoNoLaps, meoNoTurnMs, type MeoNoRound } from "./meo-no";
import { isPartyGame, NOI_TU_MAX_STAKE, partyBotId, partyGameInfo, supportsPartyBot, type PartyGame } from "./party-game-info";
import { normalizePartyWord, partyStartingWord, partyWordChoices } from "./party-words";

type Draw = (count: number) => number;
type WolfRole = "wolf" | "seer" | "villager";
type Seat = { memberId: string; left?: true };
type Ballot = { voter: string; target: string };
type ChatLine = { memberId: string; text: string; at: number };
type RoundNotice = { text: string; memberId?: string };
type RoundResult = { text: string; winners: string[]; wager?: { potCents: number; refunded: boolean } };

type Wolves = {
  kind: "ma-soi"; phase: "night" | "day" | "vote"; night: number;
  roles: { memberId: string; role: WolfRole }[]; out: string[]; votes: Ballot[]; ready: string[];
  vision?: { night: number; memberId: string; wolf: boolean };
};
type Spy = {
  kind: "gian-diep"; phase: "clue" | "vote"; spy: string;
  words: readonly [string, string]; clues: { memberId: string; text: string }[]; votes: Ballot[];
};
type Chain = {
  kind: "noi-tu"; turn: string; out: string[]; chain: { phrase: string; memberId?: string }[];
};
type FishCard = 1 | 2 | 3 | "wave";
type Fishing = {
  kind: "meo-san-ca"; turn: string; lap: number; catch: number; draws: number;
  deck: FishCard[]; scores: { memberId: string; fish: number }[]; lastCard?: FishCard;
};
type Kitchen = {
  kind: "bep-meo"; turn: string; lap: number; portions: number; draws: number; heat: number; cooled: boolean;
  deck: KitchenCard[]; scores: { memberId: string; served: number }[]; lastCard?: KitchenCard;
};
type Round = Wolves | Spy | Chain | Fishing | Kitchen | AnimalDuelRound | MeoNoRound;

export type PartyRoom = WaitingRoomClock & {
  id: string; game: PartyGame; hostId: string; seats: Seat[];
  step: number; updatedAt: number; deadline?: number; round?: Round;
  notice?: RoundNotice; result?: RoundResult; chat: ChatLine[];
  practice?: true;
  stake?: number; potCents?: number; wageredBy?: string[];
};

const moves = ["vote", "inspect", "ready", "clue", "word", "pass", "draw", "bank", "cool", "duel"] as const;
type Move = typeof moves[number];
export type PartyCommand =
  | { action: "create"; practice?: true; stake?: number }
  | { action: "join" | "leave" | "start" | "rematch"; roomId: string }
  | { action: "say"; roomId: string; value: string }
  | { action: Move; roomId: string; step: number; value?: string };

export class PartyGameError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function requireParty(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new PartyGameError(message, status);
}

const roomActions = ["join", "leave", "start", "rematch"] as const;

export function parsePartyCommand(data: unknown): PartyCommand {
  requireParty(data && typeof data === "object" && !Array.isArray(data), "Thao tác phòng chơi không hợp lệ.");
  const { action, roomId, step, value, practice, stake } = data as Record<string, unknown>;
  if (action === "create") {
    requireParty(practice === undefined || practice === true, "Chọn chế độ phòng hợp lệ.");
    requireParty(stake === undefined || (typeof stake === "number" && Number.isSafeInteger(stake) &&
      stake >= 0 && stake <= NOI_TU_MAX_STAKE), "Mức cược phải là số nguyên hợp lệ từ 0 trở lên.");
    return { action, ...(practice ? { practice } : {}), ...(stake ? { stake } : {}) };
  }
  requireParty(typeof roomId === "string" && /^[A-Z2-9]{5}$/.test(roomId), "Mã phòng gồm 5 ký tự.");
  const roomAction = roomActions.find(kind => kind === action);
  if (roomAction) return { action: roomAction, roomId };
  if (action === "say") {
    requireParty(typeof value === "string", "Nhập tin nhắn.");
    return { action, roomId, value };
  }
  const move = moves.find(kind => kind === action);
  requireParty(move && typeof step === "number" && Number.isSafeInteger(step) && step > 0 &&
    (value === undefined || typeof value === "string"), "Thao tác lượt chơi không hợp lệ.");
  return { action: move, roomId, step, value };
}

const spyWords = [
  ["cà phê", "trà sữa"], ["bánh mì", "xôi"], ["biển cả", "hồ nước"],
  ["ô tô", "xe buýt"], ["vở viết", "sách giáo khoa"], ["mèo con", "chó con"],
  ["kẹo dẻo", "thạch trái cây"], ["mưa rào", "tuyết rơi"], ["sân ga", "bến xe"],
  ["mặt trời", "mặt trăng"], ["bóng rổ", "bóng chuyền"], ["rạp phim", "nhà hát"],
  ["trái đào", "trái mận"], ["trà đào", "nước cam"], ["tàu hỏa", "tàu thủy"],
  ["cửa sổ", "cửa ra vào"], ["cầu vồng", "pháo hoa"], ["gấu trúc", "gấu nâu"],
  ["kính râm", "kính bơi"], ["quạt điện", "máy lạnh"], ["nón lá", "mũ rơm"],
  ["bút mực", "bút chì"], ["bông hồng", "hoa sen"], ["đèn pin", "đèn bàn"],
  ["sữa chua", "kem sữa"], ["cá vàng", "cá chép"], ["đôi dép", "đôi giày"],
  ["lá thư", "bưu thiếp"], ["bánh quy", "bánh kem"], ["bếp lửa", "lò nướng"],
] as const;

const duration = { night: 55_000, day: 75_000, vote: 40_000, clue: 65_000, word: 35_000, fishing: 35_000, kitchen: 35_000 };
const maxWolfNights = 8;
const maxChainLength = 101;
const fishingLaps = 3;
const chatLimit = 32;
const roomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const botDelay = 850;
const kitchenDeck = (Object.keys(kitchenCards) as KitchenCard[]).flatMap(card =>
  Array.from({ length: kitchenCards[card].copies }, () => card));

function shuffle<T>(values: readonly T[], draw: Draw) {
  const deck = [...values];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function newFishDeck(draw: Draw) {
  const cards: FishCard[] = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3,
    "wave", "wave", "wave", "wave", "wave", "wave", "wave"];
  return shuffle(cards, draw);
}

const players = (room: PartyRoom) => room.seats.filter(seat => !seat.left).map(seat => seat.memberId);
const partyHasGuest = (room: PartyRoom) => players(room).filter(id => id !== partyBotId).length > 1;
const partyWaitingExpired = (room: PartyRoom, now: number) => waitingRoomExpired(room, now, partyHasGuest(room));
const playing = (room: PartyRoom) => !!room.round && !room.result;
const living = (room: PartyRoom, out: readonly string[]) => players(room).filter(id => !out.includes(id));
const statusOf = (room: PartyRoom) => room.result ? "finished" as const : room.round ? "playing" as const : "waiting" as const;

function advance(room: PartyRoom, at: number, ms: number) {
  room.updatedAt = at;
  const botTurn = room.practice && room.round && "turn" in room.round && room.round.turn === partyBotId;
  room.deadline = at + (botTurn ? botDelay : ms);
  room.step++;
}

function finish(room: PartyRoom, at: number, text: string, winners: string[]) {
  room.result = { text, winners };
  room.updatedAt = at;
  room.step++;
  delete room.deadline;
}

function nextSeat(room: PartyRoom, current: string, eligible: readonly string[]) {
  const order = room.seats.map(seat => seat.memberId);
  const after = order.indexOf(current);
  return order.slice(after + 1).find(id => eligible.includes(id)) ?? order.find(id => eligible.includes(id));
}

function chooseTarget(votes: Ballot[], validVoters: readonly string[], targets: readonly string[]) {
  const counts = new Map<string, number>();
  for (const vote of votes) {
    if (validVoters.includes(vote.voter) && targets.includes(vote.target))
      counts.set(vote.target, (counts.get(vote.target) ?? 0) + 1);
  }
  const ordered = [...counts].sort((a, b) => b[1] - a[1]);
  return ordered.length && ordered[0][1] !== ordered[1]?.[1] ? ordered[0][0] : undefined;
}

function putVote(votes: Ballot[], voter: string, target: string) {
  const previous = votes.find(ballot => ballot.voter === voter);
  requireParty(!previous || previous.target === target, "Bạn đã chốt lựa chọn của lượt này.", 409);
  if (!previous) votes.push({ voter, target });
}

const voted = (votes: Ballot[], id: string) => votes.find(vote => vote.voter === id)?.target;
const roleOf = (round: Wolves, id: string) => round.roles.find(entry => entry.memberId === id)?.role;

function wolvesFinished(room: PartyRoom, round: Wolves, at: number) {
  const alive = living(room, round.out);
  const wolves = alive.filter(id => roleOf(round, id) === "wolf");
  if (!wolves.length) {
    finish(room, at, "Phe Làng thắng", players(room).filter(id => roleOf(round, id) !== "wolf"));
  } else if (wolves.length * 2 >= alive.length) {
    finish(room, at, "Phe Sói thắng", players(room).filter(id => roleOf(round, id) === "wolf"));
  }
  return !!room.result;
}

function advanceWolves(room: PartyRoom, round: Wolves, at: number) {
  const alive = living(room, round.out);
  if (round.phase === "night") {
    const wolves = alive.filter(id => roleOf(round, id) === "wolf");
    const target = chooseTarget(round.votes, wolves, alive.filter(id => !wolves.includes(id)));
    if (target) round.out.push(target);
    room.notice = target ? { text: "Rời làng sau đêm", memberId: target } : { text: "Đêm qua cả làng vẫn bình an." };
    if (wolvesFinished(room, round, at)) return;
    round.phase = "day";
    round.ready = [];
    round.votes = [];
    advance(room, at, duration.day);
  } else if (round.phase === "day") {
    round.phase = "vote";
    round.votes = [];
    advance(room, at, duration.vote);
  } else {
    const target = chooseTarget(round.votes, alive, alive);
    if (target) round.out.push(target);
    room.notice = target ? { text: "Rời làng theo phiếu bầu", memberId: target } : { text: "Làng chưa thống nhất kết quả bỏ phiếu." };
    if (wolvesFinished(room, round, at)) return;
    if (round.night >= maxWolfNights) {
      finish(room, at, "Hai phe hòa sau tám vòng", []);
      return;
    }
    round.phase = "night";
    round.night++;
    round.votes = [];
    advance(room, at, duration.night);
  }
}

function moveWolves(room: PartyRoom, round: Wolves, id: string, command: Extract<PartyCommand, { step: number }>, at: number) {
  const alive = living(room, round.out);
  requireParty(alive.includes(id), "Bạn đang theo dõi phần còn lại của ván.", 403);
  const { action, value } = command;
  if (round.phase === "night") {
    const role = roleOf(round, id);
    requireParty(value && alive.includes(value) && value !== id, "Chọn một người đang chơi.");
    if (action === "inspect") {
      requireParty(role === "seer" && round.vision?.night !== round.night, "Tiên tri được soi một lần mỗi đêm.", 409);
      round.vision = { night: round.night, memberId: value, wolf: roleOf(round, value) === "wolf" };
    } else {
      requireParty(action === "vote" && role === "wolf" && roleOf(round, value) !== "wolf", "Chọn một người phe Làng.", 403);
      putVote(round.votes, id, value);
    }
    const wolvesDone = alive.every(player => roleOf(round, player) !== "wolf" || voted(round.votes, player));
    const seerDone = round.vision?.night === round.night || !alive.some(player => roleOf(round, player) === "seer");
    if (wolvesDone && seerDone) advanceWolves(room, round, at);
  } else if (round.phase === "day") {
    requireParty(action === "ready", "Đang ở lượt thảo luận.", 409);
    if (!round.ready.includes(id)) round.ready.push(id);
    if (alive.every(player => round.ready.includes(player))) advanceWolves(room, round, at);
  } else {
    requireParty(action === "vote" && value && value !== id && alive.includes(value), "Chọn người bạn nghi ngờ.");
    putVote(round.votes, id, value);
    if (alive.every(player => voted(round.votes, player))) advanceWolves(room, round, at);
  }
}

function finishSpy(room: PartyRoom, round: Spy, at: number) {
  const active = players(room);
  const found = !active.includes(round.spy) || chooseTarget(round.votes, active, active) === round.spy;
  finish(room, at, found ? "Cả nhóm đã tìm ra gián điệp" : "Gián điệp thắng",
    found ? active.filter(id => id !== round.spy) : [round.spy]);
}

function advanceSpy(room: PartyRoom, round: Spy, at: number) {
  if (round.phase === "vote") {
    finishSpy(room, round, at);
    return;
  }
  round.phase = "vote";
  advance(room, at, duration.vote);
}

function roomText(value: unknown, max: number) {
  requireParty(typeof value === "string", "Nhập nội dung.");
  const text = value.normalize("NFC").replace(/[\u0000-\u001F\u007F]/gu, " ").replace(/\s+/gu, " ").trim();
  requireParty(text.length > 0 && text.length <= max, "Nội dung cần từ 1 đến " + max + " ký tự.");
  return text;
}

function moveSpy(room: PartyRoom, round: Spy, id: string, command: Extract<PartyCommand, { step: number }>, at: number) {
  const active = players(room);
  const { action, value } = command;
  if (round.phase === "clue") {
    requireParty(action === "clue", "Hãy gửi gợi ý trước.");
    const text = roomText(value, 120);
    const secret = round.words[round.spy === id ? 1 : 0];
    const words = " " + normalizePartyWord(text).replace(/[^\p{L}\p{M} ]/gu, " ").replace(/\s+/gu, " ") + " ";
    requireParty(!words.includes(" " + secret + " "), "Giữ kín từ khóa trong gợi ý.");
    const previous = round.clues.find(clue => clue.memberId === id);
    requireParty(!previous || previous.text === text, "Bạn đã gửi gợi ý.", 409);
    if (!previous) round.clues.push({ memberId: id, text });
    if (active.every(player => round.clues.some(clue => clue.memberId === player))) advanceSpy(room, round, at);
  } else {
    requireParty(action === "vote" && value && value !== id && active.includes(value), "Chọn người bạn nghi ngờ.");
    putVote(round.votes, id, value);
    if (active.every(player => voted(round.votes, player))) advanceSpy(room, round, at);
  }
}

const trailingWord = (round: Chain) => normalizePartyWord(round.chain.at(-1)!.phrase).split(" ")[1];

function passWord(room: PartyRoom, round: Chain, id: string, at: number) {
  if (!round.out.includes(id)) round.out.push(id);
  const active = living(room, round.out);
  room.notice = { text: "Rời vòng nối từ", memberId: id };
  if (active.length <= 1) finish(room, at, "Đã kết thúc vòng nối từ", active);
  else if (round.turn === id) {
    round.turn = nextSeat(room, id, active)!;
    advance(room, at, duration.word);
  }
}

function moveWord(room: PartyRoom, round: Chain, id: string, command: Extract<PartyCommand, { step: number }>, at: number) {
  requireParty(round.turn === id, "Chưa đến lượt bạn.", 409);
  if (command.action === "pass") {
    passWord(room, round, id, at);
    return;
  }
  requireParty(command.action === "word", "Nhập cụm hai tiếng để nối.");
  const phrase = normalizePartyWord(roomText(command.value, 50));
  const lead = trailingWord(round);
  const played = new Set(round.chain.map(entry => normalizePartyWord(entry.phrase)));
  requireParty(phrase.startsWith(lead + " "), "Cụm từ cần bắt đầu bằng “" + lead + "”.");
  requireParty(!played.has(phrase), "Cụm từ này đã được dùng.");
  requireParty(partyWordChoices(lead).includes(phrase), "Cụm từ chưa có trong bộ từ của trò chơi.");
  round.chain.push({ memberId: id, phrase });
  delete room.notice;
  played.add(phrase);
  const active = living(room, round.out);
  if (!partyWordChoices(trailingWord(round)).some(choice => !played.has(choice))) {
    finish(room, at, "Đã nối đến cụm cuối", [id]);
  } else if (round.chain.length >= maxChainLength) {
    finish(room, at, "Cùng đi hết 100 lượt nối", active);
  } else {
    round.turn = nextSeat(room, id, active)!;
    advance(room, at, duration.word);
  }
}

function finishFishing(room: PartyRoom, round: Fishing, at: number) {
  const active = players(room);
  const scores = round.scores.filter(score => active.includes(score.memberId));
  const most = scores.reduce((highest, score) => Math.max(highest, score.fish), 0);
  finish(room, at, "Giỏ cá lớn nhất có " + most + " cá", scores.filter(score => score.fish === most).map(score => score.memberId));
}

function endFishTurn(room: PartyRoom, round: Fishing, at: number, bank: boolean) {
  const id = round.turn;
  if (bank) round.scores.find(score => score.memberId === id)!.fish += round.catch;
  room.notice = bank ? { text: "Cất " + round.catch + " cá", memberId: id }
    : { text: "Sóng lớn cuốn đi cá của lượt này", memberId: id };
  round.catch = 0;
  round.draws = 0;
  const active = players(room);
  const next = nextSeat(room, round.turn, active);
  const order = room.seats.map(seat => seat.memberId);
  if (next && order.indexOf(next) <= order.indexOf(id)) round.lap++;
  if (!next || active.length < 2 || round.lap > fishingLaps) {
    round.lap = Math.min(round.lap, fishingLaps);
    finishFishing(room, round, at);
  } else {
    round.turn = next;
    advance(room, at, duration.fishing);
  }
}

function moveFish(room: PartyRoom, round: Fishing, id: string, command: Extract<PartyCommand, { step: number }>, at: number, draw: Draw) {
  requireParty(round.turn === id, "Chưa đến lượt bạn.", 409);
  if (command.action === "bank") {
    requireParty(round.catch > 0, "Hãy rút một thẻ cá trước.");
    endFishTurn(room, round, at, true);
    return;
  }
  requireParty(command.action === "draw", "Chọn rút thẻ hoặc cất cá.");
  if (!round.deck.length) round.deck = newFishDeck(draw);
  const card = round.deck.pop()!;
  round.lastCard = card;
  if (card === "wave") {
    endFishTurn(room, round, at, false);
    return;
  }
  round.catch += card;
  round.draws++;
  room.notice = { text: "Bắt được " + card + " cá", memberId: id };
  if (round.draws >= 3) endFishTurn(room, round, at, true);
  else room.step++;
}

function finishKitchen(room: PartyRoom, round: Kitchen, at: number) {
  const active = players(room);
  const scores = round.scores.filter(score => active.includes(score.memberId));
  const most = Math.max(0, ...scores.map(score => score.served));
  finish(room, at, `Bày được nhiều nhất ${most} phần`, scores.filter(score => score.served === most).map(score => score.memberId));
}

function endKitchenTurn(room: PartyRoom, round: Kitchen, at: number, serve: boolean) {
  const memberId = round.turn;
  if (serve) {
    round.scores.find(score => score.memberId === memberId)!.served += round.portions;
    round.heat = Math.max(0, round.heat - 1);
    room.notice = { text: round.portions ? `Đã bày ${round.portions} phần` : "Qua lượt", memberId };
  }
  round.portions = 0;
  round.draws = 0;
  round.cooled = false;
  const active = players(room);
  const next = nextSeat(room, memberId, active);
  if (!next || active.length < 2) {
    finishKitchen(room, round, at);
    return;
  }
  if (room.seats.findIndex(seat => seat.memberId === next) <= room.seats.findIndex(seat => seat.memberId === memberId)) {
    if (round.lap === kitchenLaps) {
      finishKitchen(room, round, at);
      return;
    }
    round.lap++;
  }
  round.turn = next;
  advance(room, at, duration.kitchen);
}

function moveKitchen(room: PartyRoom, round: Kitchen, id: string, action: Move, at: number, draw: Draw) {
  requireParty(round.turn === id, "Chưa đến lượt bạn.", 409);
  if (action === "bank") {
    endKitchenTurn(room, round, at, true);
    return;
  }
  if (action === "cool") {
    requireParty(!round.cooled && round.heat > 0, "Có thể làm mát một lần mỗi lượt khi bếp nóng.");
    round.cooled = true;
    round.heat = Math.max(0, round.heat - kitchenCoolAmount);
    room.notice = { text: "Đã làm mát bếp", memberId: id };
    room.step++;
    return;
  }
  requireParty(action === "draw", "Chọn rút nguyên liệu, làm mát hoặc bày món.");
  if (!round.deck.length) round.deck = shuffle(kitchenDeck, draw);
  round.lastCard = round.deck.pop()!;
  const card = kitchenCards[round.lastCard];
  round.portions += card.portions;
  round.draws++;
  round.heat = Math.max(0, round.heat + card.heat);
  if (round.heat >= kitchenHeatLimit) {
    round.heat = 0;
    room.notice = { text: `Rút ${card.name.toLowerCase()} · Món cháy vì bếp quá nóng`, memberId: id };
    endKitchenTurn(room, round, at, false);
  } else if (round.draws === kitchenDrawLimit) {
    endKitchenTurn(room, round, at, true);
  } else {
    room.notice = { text: `Rút ${card.name.toLowerCase()}`, memberId: id };
    room.step++;
  }
}

function finishAnimalDuel(room: PartyRoom, fighters: readonly AnimalDuelFighter[], at: number) {
  const winners = animalDuelWinners(fighters);
  finish(room, at, winners.length === 1 ? "Đã tìm được người thắng" : "Ván hòa", winners);
}

function animalDuelReady(round: AnimalDuelRound, fighters: readonly AnimalDuelFighter[]) {
  return fighters.every(fighter => fighter.memberId === partyBotId ||
    round.choices.some(choice => choice.memberId === fighter.memberId));
}

function endAnimalDuelRound(room: PartyRoom, round: AnimalDuelRound, at: number, draw: Draw) {
  const active = players(room);
  const fighters = animalDuelLiving(round, active);
  if (fighters.length < 2) {
    finishAnimalDuel(room, fighters, at);
    return;
  }
  const bot = fighters.find(fighter => fighter.memberId === partyBotId);
  if (bot) round.choices.push({ memberId: bot.memberId, move: animalDuelBotMove(bot, fighters.filter(fighter => fighter !== bot), draw) });
  resolveAnimalDuelRound(round, fighters);
  const surviving = animalDuelLiving(round, active);
  if (surviving.length < 2 || round.number === animalDuelMaxRounds) finishAnimalDuel(room, surviving, at);
  else {
    round.number++;
    advance(room, at, animalDuelRoundMs);
  }
}

function moveAnimalDuel(room: PartyRoom, round: AnimalDuelRound, id: string, value: string | undefined, at: number, draw: Draw) {
  const fighters = animalDuelLiving(round, players(room));
  const fighter = fighters.find(row => row.memberId === id);
  requireParty(fighter, "Bạn đã rời vòng đấu.", 409);
  requireParty(!round.choices.some(choice => choice.memberId === id), "Bạn đã chọn thẻ cho vòng này.", 409);
  const move = animalDuelMove(value);
  requireParty(move && animalDuelCanPlay(move, fighter, fighters), "Thẻ hoặc mục tiêu này chưa dùng được.");
  round.choices.push({ memberId: id, move });
  if (animalDuelReady(round, fighters)) endAnimalDuelRound(room, round, at, draw);
}

function finishMeoNo(room: PartyRoom, round: MeoNoRound, at: number) {
  const active = players(room);
  const scores = round.scores.filter(score => active.includes(score.memberId));
  const high = Math.max(0, ...scores.map(score => score.saved));
  const winners = scores.filter(score => score.saved === high).map(score => score.memberId);
  finish(room, at, winners.length === 1 ? "Đã tìm được mèo thắng cuộc" : "Hòa điểm", winners);
}

function nextMeoNoTurn(room: PartyRoom, round: MeoNoRound, at: number) {
  const active = players(room);
  const next = nextSeat(room, round.turn, active);
  const firstOfLap = next && room.seats.findIndex(seat => seat.memberId === next) <=
    room.seats.findIndex(seat => seat.memberId === round.turn);
  if (active.length < 2 || !next || !round.deck.length || (firstOfLap && round.lap === meoNoLaps) ||
      round.scores.some(score => score.saved >= meoNoGoal)) {
    finishMeoNo(room, round, at);
    return;
  }
  if (firstOfLap) round.lap++;
  round.turn = next;
  advance(room, at, meoNoTurnMs);
}

function moveMeoNo(room: PartyRoom, round: MeoNoRound, id: string, action: Move, at: number) {
  const score = round.scores.find(item => item.memberId === id);
  requireParty(score && round.turn === id, "Chưa đến lượt bạn.", 409);
  requireParty(action === "draw" || action === "bank", "Chọn rút thẻ hoặc chốt giỏ.");
  if (action === "draw") {
    const card = drawMeoNoCard(round, score, players(room));
    requireParty(card, "Bộ bài đã hết.", 409);
    room.notice = { memberId: id, text: meoNoCards[card].label };
  } else {
    requireParty(score.basket > 0, "Giỏ đang trống.");
    room.notice = { memberId: id, text: `Chốt ${score.basket} bắp` };
    score.saved += score.basket;
    score.basket = 0;
  }
  nextMeoNoTurn(room, round, at);
}

function movePartyBot(room: PartyRoom, round: Chain | Fishing | Kitchen | MeoNoRound, at: number, draw: Draw) {
  const move = { roomId: room.id, step: room.step };
  if (round.kind === "noi-tu") {
    const used = new Set(round.chain.map(entry => normalizePartyWord(entry.phrase)));
    const possible = partyWordChoices(trailingWord(round)).filter(word => !used.has(word));
    const playable = possible.filter(word => partyWordChoices(word.split(" ")[1]).some(next => next !== word && !used.has(next)));
    const choices = playable.length ? playable : possible;
    if (choices.length) moveWord(room, round, partyBotId, { ...move, action: "word", value: choices[draw(choices.length)] }, at);
    else passWord(room, round, partyBotId, at);
    return;
  }
  if (round.kind === "bep-meo") {
    const canCool = round.heat >= 3 && !round.cooled;
    const shouldServe = round.portions >= 5 || (round.heat >= 3 && round.portions > 0);
    const action = canCool ? "cool" : shouldServe ? "bank" : "draw";
    moveKitchen(room, round, partyBotId, action, at, draw);
  } else if (round.kind === "meo-no") {
    const bot = round.scores.find(score => score.memberId === partyBotId)!;
    const shouldBank = bot.basket > 0 && (bot.basket >= 4 || bot.saved + bot.basket >= meoNoGoal || round.lap >= meoNoLaps - 1);
    moveMeoNo(room, round, partyBotId, shouldBank ? "bank" : "draw", at);
  } else {
    const action = round.catch >= 3 || round.draws >= 2 ? "bank" : "draw";
    moveFish(room, round, partyBotId, { ...move, action }, at, draw);
  }
  if (!room.result && round.turn === partyBotId) room.deadline = at + botDelay;
}

function start(club: Club, room: PartyRoom, at: number, draw: Draw) {
  const seats = players(room);
  const min = partyGameInfo[room.game].min;
  requireParty(seats.length >= min, "Cần ít nhất " + min + " người để bắt đầu.");
  if (room.stake) {
    const wager = wordChainFunds(club, at).start({ stake: room.stake, players: seats.map(id => ({ id })) });
    if (wager) {
      room.potCents = wager.potCents;
      room.wageredBy = seats;
    }
  }
  delete room.notice;
  switch (room.game) {
    case "ma-soi": {
      const order = shuffle(seats, draw);
      const wolves = Math.floor((seats.length + 1) / 4);
      const roles = order.map((memberId, index) => ({
        memberId, role: index < wolves ? "wolf" as const : index === wolves ? "seer" as const : "villager" as const,
      }));
      room.round = { kind: room.game, phase: "night", night: 1, roles, out: [], votes: [], ready: [] };
      advance(room, at, duration.night);
      break;
    }
    case "gian-diep": {
      const pair = spyWords[draw(spyWords.length)];
      const words = draw(2) ? [pair[1], pair[0]] as const : pair;
      room.round = { kind: room.game, phase: "clue", spy: seats[draw(seats.length)], words, clues: [], votes: [] };
      advance(room, at, duration.clue);
      break;
    }
    case "noi-tu": {
      room.round = { kind: room.game, turn: room.practice ? room.hostId : seats[draw(seats.length)], out: [], chain: [{ phrase: partyStartingWord(draw) }] };
      advance(room, at, duration.word);
      break;
    }
    case "bep-meo": {
      room.round = { kind: room.game, turn: seats[0], lap: 1, portions: 0, draws: 0, heat: 0, cooled: false,
        deck: shuffle(kitchenDeck, draw), scores: seats.map(memberId => ({ memberId, served: 0 })) };
      advance(room, at, duration.kitchen);
      break;
    }
    case "dau-thu": {
      room.round = startAnimalDuelRound(room.practice ? seats : shuffle(seats, draw));
      advance(room, at, animalDuelRoundMs);
      break;
    }
    case "meo-no": {
      const order = room.practice ? seats : shuffle(seats, draw);
      room.seats = order.map(memberId => ({ memberId }));
      room.round = { kind: room.game, turn: order[0], lap: 1, deck: shuffle(meoNoCardDeck, draw),
        scores: order.map(memberId => ({ memberId, basket: 0, saved: 0 })) };
      advance(room, at, meoNoTurnMs);
      break;
    }
    case "meo-san-ca": {
      room.round = { kind: room.game, turn: seats[0], lap: 1, catch: 0, draws: 0, deck: newFishDeck(draw),
        scores: seats.map(memberId => ({ memberId, fish: 0 })) };
      advance(room, at, duration.fishing);
      break;
    }
  }
}

function leave(room: PartyRoom, id: string, at: number, draw: Draw) {
  if (!room.round) {
    room.seats = room.seats.filter(seat => seat.memberId !== id);
    updateWaitingRoomOccupancy(room, partyHasGuest(room), at);
  }
  else room.seats.find(seat => seat.memberId === id)!.left = true;
  room.updatedAt = at;
  const active = players(room);
  if (room.hostId === id && active.length) room.hostId = active[0];
  const round = room.round;
  if (!round || room.result || !active.length) return;
  switch (round.kind) {
    case "ma-soi":
      wolvesFinished(room, round, at);
      break;
    case "gian-diep":
      if (id === round.spy || active.length < 2) finishSpy(room, round, at);
      else if (round.phase === "clue" && active.every(player => round.clues.some(clue => clue.memberId === player))) advanceSpy(room, round, at);
      else if (round.phase === "vote" && active.every(player => voted(round.votes, player))) finishSpy(room, round, at);
      break;
    case "noi-tu":
      passWord(room, round, id, at);
      break;
    case "bep-meo":
      if (round.turn === id) {
        room.notice = { text: "Đã rời bàn", memberId: id };
        endKitchenTurn(room, round, at, false);
      } else if (active.length < 2) finishKitchen(room, round, at);
      break;
    case "meo-san-ca":
      if (round.turn === id) endFishTurn(room, round, at, true);
      else if (active.length < 2) finishFishing(room, round, at);
      break;
    case "dau-thu": {
      round.choices = round.choices.filter(choice => choice.memberId !== id);
      const fighters = animalDuelLiving(round, active);
      if (fighters.length < 2 || animalDuelReady(round, fighters)) endAnimalDuelRound(room, round, at, draw);
      break;
    }
    case "meo-no":
      if (active.length < 2) finishMeoNo(room, round, at);
      else if (id === round.turn) nextMeoNoTurn(room, round, at);
      break;
  }
}

function settleWordChainWager(club: Club, room: PartyRoom) {
  const { result, stake, potCents, wageredBy } = room;
  if (!potCents || !wageredBy || (!result && players(room).length > 0)) return false;
  const winnerId = result?.winners.length === 1 && players(room).includes(result.winners[0]) ? result.winners[0] : undefined;
  delete room.potCents;
  delete room.wageredBy;
  const settlement = wordChainFunds(club, room.updatedAt).finish({
    stake, potCents, wageredBy, players: wageredBy.map(id => ({ id })),
  }, winnerId);
  if (result && settlement) result.wager = { potCents: settlement.potCents, refunded: "refunded" in settlement };
  return true;
}

export function settlePartyRooms(club: Club, now: number, draw: Draw = secureGameIndex) {
  const rooms = club.games?.partyRooms;
  if (!rooms?.length) return false;
  const active = new Set(club.members.filter(member => member.active).map(member => member.id));
  let changed = false;
  for (const room of rooms) {
    if (!isPartyGame(room.game)) continue;
    for (const id of players(room)) {
      if (id === partyBotId || active.has(id)) continue;
      leave(room, id, now, draw);
      changed = true;
    }
    const round = room.round;
    while (round && !room.result && room.deadline !== undefined && room.deadline <= now && players(room).length) {
      const at = room.deadline;
      if (room.practice && "turn" in round && round.turn === partyBotId) movePartyBot(room, round, at, draw);
      else if (round.kind === "ma-soi") advanceWolves(room, round, at);
      else if (round.kind === "gian-diep") advanceSpy(room, round, at);
      else if (round.kind === "noi-tu") passWord(room, round, round.turn, at);
      else if (round.kind === "bep-meo") endKitchenTurn(room, round, at, true);
      else if (round.kind === "dau-thu") endAnimalDuelRound(room, round, at, draw);
      else if (round.kind === "meo-no") {
        room.notice = { memberId: round.turn, text: "Hết giờ rút thẻ" };
        nextMeoNoTurn(room, round, at);
      }
      else endFishTurn(room, round, at, true);
      changed = true;
    }
    if (settleWordChainWager(club, room)) changed = true;
  }
  const recentResults = new Set(rooms.filter(room => room.result).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60));
  const retained = rooms.filter(room => isPartyGame(room.game) && players(room).some(id => id !== partyBotId) && (playing(room) ||
    (room.result ? recentResults.has(room) && room.updatedAt + OCCUPIED_WAITING_ROOM_TIMEOUT_MS > now : !partyWaitingExpired(room, now))));
  if (retained.length === rooms.length) return changed;
  club.games!.partyRooms = retained;
  return true;
}

function roomCode(rooms: readonly PartyRoom[], draw: Draw) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = Array.from({ length: 5 }, () => roomAlphabet[draw(roomAlphabet.length)]).join("");
    if (!rooms.some(room => room.id === code)) return code;
  }
  throw new PartyGameError("Chưa tạo được mã phòng. Vui lòng thử lại.", 503);
}

function canChat(room: PartyRoom, memberId: string) {
  if (room.practice) return false;
  if (room.round?.kind === "ma-soi" && !room.result) {
    return room.round.phase === "day" && !room.round.out.includes(memberId);
  }
  return room.round?.kind !== "gian-diep" || !!room.result;
}

export function applyPartyCommand(club: Club, game: PartyGame, id: string, command: PartyCommand, now: number, draw: Draw = secureGameIndex) {
  requireParty(isPartyGame(game) && club.members.some(member => member.id === id && member.active),
    "Đăng nhập để chơi.", 401);
  settlePartyRooms(club, now, draw);
  const games = club.games ??= { wallets: {}, rooms: [] };
  const rooms = games.partyRooms ??= [];
  const own = rooms.find(room => room.game === game && !room.result && players(room).includes(id));
  if (command.action === "create") {
    requireParty(!command.practice || supportsPartyBot(game), "Trò này chơi cùng thành viên trong phòng.");
    const stake = command.stake ?? 0;
    requireParty(!stake || (game === "noi-tu" && !command.practice), "Cược hạt dẻ áp dụng cho phòng Nối từ chơi cùng thành viên.");
    if (own) return own.id;
    requireParty(rooms.filter(room => !room.result).length < 60, "Phòng chơi đang đầy. Hãy vào phòng có sẵn.", 409);
    if (stake) wordChainFunds(club, now).checkAffordable(id, stake);
    const room: PartyRoom = { id: roomCode(rooms, draw), hostId: id, game, seats: [{ memberId: id }],
      step: 0, updatedAt: now, waitingAloneSince: now, chat: [] };
    if (stake) room.stake = stake;
    if (command.practice) {
      room.practice = true;
      room.seats.push({ memberId: partyBotId });
      start(club, room, now, draw);
    }
    rooms.push(room);
    return room.id;
  }
  const room = rooms.find(item => item.id === command.roomId && item.game === game);
  requireParty(room, "Phòng đã đóng hoặc mã phòng không đúng.", 404);
  const seated = players(room).includes(id);
  if (command.action === "join") {
    if (seated) return room.id;
    requireParty(!room.practice, "Đây là ván luyện tập riêng.", 403);
    requireParty(!own, "Hãy rời phòng hiện tại trước.", 409);
    requireParty(!room.round && room.seats.length < partyGameInfo[game].max, "Phòng đã đủ người hoặc đã bắt đầu.", 409);
    if (room.stake) wordChainFunds(club, now).checkAffordable(id, room.stake);
    room.seats.push({ memberId: id });
    updateWaitingRoomOccupancy(room, partyHasGuest(room), now);
    room.updatedAt = now;
    return room.id;
  }
  requireParty(seated, "Bạn chưa vào phòng này.", 403);
  if (command.action === "leave") {
    if (room.practice) room.seats = [];
    else leave(room, id, now, draw);
    settleWordChainWager(club, room);
    if (!players(room).length) rooms.splice(rooms.indexOf(room), 1);
    return;
  }
  if (command.action === "start") {
    requireParty(!room.round && id === room.hostId, "Chủ phòng bắt đầu ván khi phòng đang chờ.", 403);
    start(club, room, now, draw);
    return room.id;
  }
  if (command.action === "rematch") {
    requireParty(room.result && id === room.hostId && !own, "Chủ phòng có thể mở lại phòng sau khi kết thúc.", 403);
    const moved = new Set(rooms.filter(other => other !== room && other.game === game && !other.result).flatMap(players));
    room.seats = room.seats.filter(seat => !seat.left && (seat.memberId === partyBotId || !moved.has(seat.memberId)));
    delete room.round;
    delete room.result;
    delete room.notice;
    delete room.waitingAloneSince;
    updateWaitingRoomOccupancy(room, partyHasGuest(room), now);
    room.updatedAt = now;
    room.step++;
    if (room.practice) start(club, room, now, draw);
    return room.id;
  }
  if (command.action === "say") {
    requireParty(canChat(room, id), "Có thể trò chuyện khi đang chờ hoặc thảo luận.", 409);
    const text = roomText(command.value, 160);
    const last = room.chat.findLast(line => line.memberId === id);
    if (last && last.at + 1500 > now && last.text === text) return room.id;
    requireParty(!last || last.at + 700 <= now, "Chờ một chút trước khi gửi tiếp.", 429);
    room.chat = [...room.chat.slice(1 - chatLimit), { memberId: id, text, at: now }];
    if (!room.round) updateWaitingRoomOccupancy(room, partyHasGuest(room), room.updatedAt);
    room.updatedAt = now;
    return room.id;
  }
  const round = room.round;
  requireParty(round && !room.result && "step" in command && command.step === room.step, "Lượt chơi đã đổi. Hãy xem trạng thái mới.", 409);
  room.updatedAt = now;
  if (round.kind === "ma-soi") moveWolves(room, round, id, command, now);
  else if (round.kind === "gian-diep") moveSpy(room, round, id, command, now);
  else if (round.kind === "noi-tu") moveWord(room, round, id, command, now);
  else if (round.kind === "bep-meo") moveKitchen(room, round, id, command.action, now, draw);
  else if (round.kind === "dau-thu") {
    requireParty(command.action === "duel", "Chọn một thẻ để đấu.");
    moveAnimalDuel(room, round, id, command.value, now, draw);
  } else if (round.kind === "meo-no") moveMeoNo(room, round, id, command.action, now);
  else moveFish(room, round, id, command, now, draw);
  settleWordChainWager(club, room);
  return room.id;
}

function roundView(room: PartyRoom, memberId: string) {
  const round = room.round;
  if (!round) return;
  if (round.kind === "dau-thu") {
    const { choices, ...visible } = round;
    const active = players(room);
    return { ...visible, fighters: round.fighters.map(fighter => ({ ...fighter, left: !active.includes(fighter.memberId) })),
      ready: choices.map(choice => choice.memberId), ownMove: choices.find(choice => choice.memberId === memberId)?.move };
  }
  if (round.kind === "meo-no") {
    const { deck, ...visible } = round;
    const active = players(room);
    return { ...visible, remaining: deck.length, bursts: deck.filter(meoNoIsBurst).length,
      scores: round.scores.map(score => ({ ...score, left: !active.includes(score.memberId) })) };
  }
  if (round.kind === "ma-soi") {
    const role = roleOf(round, memberId);
    const alive = living(room, round.out);
    const inspected = role === "seer" ? round.vision : undefined;
    return {
      kind: round.kind, phase: round.phase, night: round.night, alive, role,
      allies: role === "wolf" ? round.roles.filter(entry => entry.role === "wolf").map(entry => entry.memberId) : [],
      inspected, chosen: voted(round.votes, memberId), ready: round.ready.includes(memberId),
      readyCount: round.ready.filter(id => alive.includes(id)).length,
      voteCount: round.phase === "vote" ? round.votes.length : undefined,
      roles: room.result ? round.roles : undefined,
    };
  }
  if (round.kind === "gian-diep") return {
    kind: round.kind, phase: round.phase, word: round.words[round.spy === memberId ? 1 : 0],
    clues: round.clues, chosen: voted(round.votes, memberId), voteCount: round.phase === "vote" ? round.votes.length : undefined,
    reveal: room.result ? { words: round.words, spy: round.spy } : undefined,
  };
  if (round.kind === "noi-tu") return {
    kind: round.kind, turn: round.turn, out: round.out, chain: round.chain, lead: trailingWord(round),
  };
  if (round.kind === "bep-meo") return {
    kind: round.kind, turn: round.turn, lap: round.lap, portions: round.portions, draws: round.draws,
    heat: round.heat, cooled: round.cooled, lastCard: round.lastCard,
    scores: round.scores.filter(score => players(room).includes(score.memberId)),
  };
  return { kind: round.kind, turn: round.turn, lap: round.lap, catch: round.catch, draws: round.draws, scores: round.scores, lastCard: round.lastCard };
}

export function partyLobbyRooms(rooms: PartyRoom[] | undefined, memberId: string, now: number) {
  return (rooms ?? []).flatMap(room => {
    if (!isPartyGame(room.game) || isRetiredGame(room.game)) return [];
    const status = statusOf(room);
    const ids = players(room);
    const member = ids.includes(memberId);
    if (room.practice || status === "finished" || !ids.length || (status === "playing" ? !member : partyWaitingExpired(room, now))) return [];
    return [{ id: room.id, game: room.game, hostId: room.hostId, count: ids.length,
      capacity: partyGameInfo[room.game].max, status, member, meta: "Mã " + room.id, stake: room.stake }];
  });
}

export function partyView(club: Club, game: PartyGame, memberId: string, revision: number, now: number, preferredId?: string) {
  const rooms = (club.games?.partyRooms ?? []).filter(room => room.game === game &&
    (playing(room) || (room.result ? room.updatedAt + OCCUPIED_WAITING_ROOM_TIMEOUT_MS > now : !partyWaitingExpired(room, now))));
  const mine = rooms.filter(room => players(room).includes(memberId));
  const room = mine.find(item => !item.result) ?? mine.find(item => item.id === preferredId) ?? mine.at(-1);
  const open = partyLobbyRooms(rooms, memberId, now).filter(item => item.status === "waiting" && item.id !== room?.id);
  return {
    revision, serverNow: now, open,
    room: room && {
      id: room.id, game, hostId: room.hostId, seats: room.seats, status: statusOf(room), step: room.step, deadline: room.deadline,
      notice: room.notice, result: room.result, chat: room.chat, canChat: canChat(room, memberId), round: roundView(room, memberId), practice: !!room.practice,
      stake: room.stake, potCents: room.potCents,
    },
  };
}
export type PartyView = ReturnType<typeof partyView>;
