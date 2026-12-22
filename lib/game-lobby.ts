import { isRosterMember, type Club } from "./club";
import { vietnamDayKey } from "./daily-quests";
import { canStrikeWithLobbyHammer, gamesView, xoSize, type LobbyHammerDraw } from "./games";
import { MYSTERY_ROOM_CAPACITY, mysteryView } from "./mystery-box";
import { ludoView } from "./co-ca-ngua";
import { cityView } from "./nhip-pho";
import { tienLenVariantName, tienLenView } from "./tien-len";
import { chessLobbyRooms } from "./co-vua-rooms";
import { partyLobbyRooms } from "./party-games";
import type { PartyGame } from "./party-game-info";

export type GameLobbyRoom = {
  id: string;
  game: "nhip-pho" | "co-ca-ngua" | "tien-len" | "xo" | "co-vua" | "mystery-box" | PartyGame;
  name: string;
  count: number;
  capacity: number;
  status: "waiting" | "playing";
  member: boolean;
  stake?: number;
  meta?: string;
};

export type GameLobbySurprise = { day: string; initial: string; takenCents?: number };
export type GameLobbyView = { balanceCents: number; rooms: GameLobbyRoom[]; surprise?: GameLobbySurprise };

export function settledGameLobbySurprise(club: Club, memberId: string, day: string): GameLobbySurprise | undefined {
  const result = club.games?.lobbyHammer;
  if (result?.day !== day || result.notice?.targetId !== memberId) return;
  const { initial, takenCents } = result.notice;
  return { day, initial, takenCents };
}

export async function drawGameLobbyHammer(club: Club, memberId: string, now: number): Promise<LobbyHammerDraw | undefined> {
  const players = club.members.filter(member => member.active && member.userId && isRosterMember(member) &&
    !(club.testAccountsDisabled && member.userId === "native:test-member"))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (players.length < 2 || !players.some(player => player.id === memberId)) return;
  const day = vietnamDayKey(now);
  const seed = new TextEncoder().encode(`${club.ownerId}:lobby-surprise:${day}`);
  const draw = new DataView(await crypto.subtle.digest("SHA-256", seed));
  const target = draw.getUint32(0) % players.length;
  if (players[target].id !== memberId) return;
  const actors = players.filter(actor => canStrikeWithLobbyHammer(club, actor.id, memberId, now));
  if (!actors.length) return;
  const actor = actors[draw.getUint32(4) % actors.length];
  const names = actor.name.trim().normalize("NFC").split(/\s+/);
  const name = draw.getUint8(8) % 2 === 0 ? names[0] : names.at(-1);
  const letter = name?.match(/\p{L}/u)?.[0];
  if (letter) return { day, actorId: actor.id, targetId: memberId, initial: [...letter.toLocaleUpperCase("vi")][0] };
}

export async function gameLobbySurprise(club: Club, memberId: string, now: number): Promise<GameLobbySurprise | undefined> {
  const day = vietnamDayKey(now);
  const previous = club.games?.lobbyHammer;
  if (previous && previous.day >= day) return settledGameLobbySurprise(club, memberId, day);
  const draw = await drawGameLobbyHammer(club, memberId, now);
  if (draw) return { day: draw.day, initial: draw.initial };
}

export function gameLobbyView(club: Club, memberId: string, revision: number, now = Date.now()): GameLobbyView {
  const games = gamesView(club, memberId, revision, false, now);
  const memberNames = new Map(club.members.map(member => [member.id, member.name]));
  const nameFor = (id: string) => memberNames.get(id) ?? "Thành viên";
  const rooms: GameLobbyRoom[] = [];

  const city = cityView(club.cityGame, memberId, now);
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
  for (const { hostId, ...room } of chessLobbyRooms(club, memberId, now)) {
    rooms.push({ ...room, game: "co-vua", name: nameFor(hostId), capacity: 2, meta: `Mã ${room.id}` });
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

  for (const { hostId, ...room } of partyLobbyRooms(club.games?.partyRooms, memberId, now)) {
    rooms.push({ ...room, name: nameFor(hostId) });
  }
  return { balanceCents: games.wallet.balanceCents, rooms };
}
