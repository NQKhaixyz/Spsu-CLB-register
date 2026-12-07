import { BLACKJACK_ROOM_CAPACITY } from "./blackjack-room";
import type { Club } from "./club";
import { gamesView, xoSize } from "./games";
import { waitingRoomExpired } from "./game-room-timeout";
import { MYSTERY_ROOM_CAPACITY, mysteryView } from "./mystery-box";
import { ludoView } from "./co-ca-ngua";
import { cityView } from "./nhip-pho";
import { tienLenVariantName, tienLenView } from "./tien-len";

export type GameLobbyRoom = {
  id: string;
  game: "nhip-pho" | "co-ca-ngua" | "tien-len" | "blackjack" | "baccarat" | "xo" | "mystery-box" | "off";
  name: string;
  count: number;
  capacity: number;
  status: "waiting" | "playing";
  member: boolean;
  stake?: number;
  meta?: string;
};

export type GameLobbyView = { balanceCents: number; rooms: GameLobbyRoom[] };

export function gameLobbyView(club: Club, memberId: string, revision: number, now = Date.now()): GameLobbyView {
  const games = gamesView(club, memberId, revision, false, now);
  const city = cityView(club.cityGame, memberId, now);
  const memberNames = new Map(club.members.map(member => [member.id, member.name]));
  const nameFor = (id: string) => memberNames.get(id) ?? "Thành viên";
  const rooms: GameLobbyRoom[] = [];

  const cityRoom = city.room;
  if (cityRoom && cityRoom.phase.kind !== "finished") {
    rooms.push({ id: cityRoom.id, game: "nhip-pho", name: nameFor(cityRoom.host),
      count: cityRoom.players.filter(player => !player.out).length, capacity: cityRoom.seats,
      status: cityRoom.phase.kind === "waiting" ? "waiting" : "playing", member: true,
      ...(cityRoom.stake && cityRoom.stake > 0 ? { stake: cityRoom.stake } : {}),
      meta: `Mã ${cityRoom.id}` });
  }
  for (const room of city.open) {
    if (room.id === cityRoom?.id) continue;
    rooms.push({ id: room.id, game: "nhip-pho", name: room.host || "Thành viên", count: room.count,
      capacity: room.seats, status: "waiting", member: false,
      ...(room.stake && room.stake > 0 ? { stake: room.stake } : {}),
      meta: `Mã ${room.id}` });
  }

  const ludo = ludoView(club.games?.ludoRooms, memberId, now);
  const ludoRoom = ludo.room;
  if (ludoRoom && ludoRoom.status !== "finished") {
    rooms.push({ id: ludoRoom.id, game: "co-ca-ngua", name: nameFor(ludoRoom.host),
      count: ludoRoom.players.filter(player => !player.out).length, capacity: ludoRoom.seats,
      status: ludoRoom.status === "waiting" ? "waiting" : "playing", member: true,
      ...(ludoRoom.stake > 0 ? { stake: ludoRoom.stake } : {}),
      meta: `Mã ${ludoRoom.id}` });
  }
  for (const room of ludo.open) {
    if (room.id === ludoRoom?.id) continue;
    rooms.push({ id: room.id, game: "co-ca-ngua", name: room.host || "Thành viên", count: room.count,
      capacity: room.seats, status: "waiting", member: false,
      ...(room.stake && room.stake > 0 ? { stake: room.stake } : {}),
      meta: `Mã ${room.id}` });
  }

  const tienLen = tienLenView(club.games?.tienLenRooms, memberId, now);
  const tienLenRoom = tienLen.room;
  if (tienLenRoom && tienLenRoom.status !== "finished") {
    rooms.push({ id: tienLenRoom.id, game: "tien-len", name: nameFor(tienLenRoom.host),
      count: tienLenRoom.players.filter(player => !player.out).length, capacity: tienLenRoom.seats,
      status: tienLenRoom.status === "waiting" ? "waiting" : "playing", member: true,
      ...(tienLenRoom.stake > 0 ? { stake: tienLenRoom.stake } : {}),
      meta: `${tienLenRoom.variant === "north" ? `${tienLenVariantName(tienLenRoom.variant)} · ` : ""}Mã ${tienLenRoom.id}` });
  }
  for (const room of tienLen.open) {
    if (room.id === tienLenRoom?.id) continue;
    rooms.push({ id: room.id, game: "tien-len", name: room.host || "Thành viên", count: room.count,
      capacity: room.seats, status: "waiting", member: false,
      ...(room.stake && room.stake > 0 ? { stake: room.stake } : {}),
      meta: `${room.variant === "north" ? `${tienLenVariantName(room.variant)} · ` : ""}Mã ${room.id}${room.bots ? ` · ${room.bots} bot` : ""}` });
  }

  const blackjackMembership = new Set((club.games?.blackjackRooms ?? [])
    .filter(room => room.seats.some(seat => seat.memberId === memberId && !seat.left)).map(room => room.id));
  const blackjackRoom = games.blackjackRooms.own;
  if (blackjackRoom) {
    const seats = blackjackRoom.seats.filter(seat => !seat.left);
    if (seats.length) {
      rooms.push({ id: blackjackRoom.id, game: "blackjack", name: nameFor(blackjackRoom.hostId),
        count: seats.length, capacity: BLACKJACK_ROOM_CAPACITY,
        status: blackjackRoom.state === "playing" ? "playing" : "waiting",
        member: blackjackMembership.has(blackjackRoom.id), meta: `Ván ${blackjackRoom.round}` });
    }
  }
  for (const room of games.blackjackRooms.open) {
    rooms.push({ id: room.id, game: "blackjack", name: nameFor(room.hostId), count: room.count,
      capacity: BLACKJACK_ROOM_CAPACITY, status: room.state === "playing" ? "playing" : "waiting",
      member: blackjackMembership.has(room.id), meta: `Ván ${room.round}` });
  }

  const baccaratTable = club.games?.baccaratTable;
  if (baccaratTable) {
    const bettorCount = baccaratTable.phase === "revealing"
      ? (baccaratTable.currentResult?.bettorCount ?? 0)
      : Object.keys(baccaratTable.bets).length;
    const isBettor = baccaratTable.phase === "revealing"
      ? !!(baccaratTable.currentResult && Object.hasOwn(baccaratTable.currentResult.settledBets, memberId))
      : Object.hasOwn(baccaratTable.bets, memberId);
    rooms.push({
      id: "salon-prive",
      game: "baccarat",
      name: "Salon Privé 24/7",
      count: bettorCount,
      capacity: 99,
      status: "playing",
      member: isBettor,
      meta: `Ván #${baccaratTable.roundNumber} · Xoay tua 20s`,
    });
  }

  for (const room of games.ownRooms) {
    if (room.status !== "playing") continue;
    const size = xoSize(room);
    rooms.push({ id: room.id, game: "xo", name: nameFor(room.hostId), count: room.guestId ? 2 : 1, capacity: 2,
      status: "playing", member: true, stake: room.stake, meta: `${size} × ${size}` });
  }
  for (const room of games.openRooms) {
    rooms.push({ id: room.id, game: "xo", name: nameFor(room.hostId), count: 1, capacity: 2,
      status: "waiting", member: room.hostId === memberId, stake: room.stake, meta: `${room.size} × ${room.size}` });
  }

  const mystery = mysteryView(club.games?.mysteryRooms, memberId, now);
  const mysteryRoom = mystery.room;
  if (mysteryRoom?.status === "waiting" || mysteryRoom?.status === "playing") {
    rooms.push({ id: mysteryRoom.id, game: "mystery-box", name: nameFor(mysteryRoom.hostId),
      count: mysteryRoom.seats.length, capacity: MYSTERY_ROOM_CAPACITY, status: mysteryRoom.status, member: true,
      stake: mysteryRoom.stake, meta: `${mysteryRoom.traps} đạn ảo` });
  }
  for (const room of mystery.open) {
    if (room.id === mysteryRoom?.id) continue;
    rooms.push({ id: room.id, game: "mystery-box", name: nameFor(room.hostId),
      count: room.count, capacity: MYSTERY_ROOM_CAPACITY, status: "waiting", member: false,
      stake: room.stake, meta: `${room.traps} đạn ảo` });
  }

  const offGameCapacity = club.members.filter(member => member.active && member.userId &&
    !(club.testAccountsDisabled && member.userId === "native:test-member")).length;
  for (const room of club.games?.offGameRooms ?? []) {
    if (room.status !== "open" || waitingRoomExpired(room.updatedAt, now)) continue;
    rooms.push({ id: room.id, game: "off", name: room.title, count: room.memberIds.length,
      capacity: offGameCapacity, status: "waiting", member: room.memberIds.includes(memberId),
      stake: room.stakeCents / 100, meta: "Chủ phòng · " + nameFor(room.hostId) });
  }

  return { balanceCents: games.wallet.balanceCents, rooms };
}
