import { blackjackHandIndex, type BlackjackCard, type BlackjackMove, type BlackjackPlayer, type BlackjackResult } from "./blackjack";

export const BLACKJACK_ROOM_CAPACITY = 6;
export const BLACKJACK_ROOM_TURN_MS = 45_000;
export const BLACKJACK_ROOM_DECKS = 2;

export type BlackjackRoomCommand =
  | { kind: "blackjackRoomCreate" | "blackjackRoomJoin"; id: string }
  | { kind: "blackjackRoomBet"; id: string; round: number; stake: number; walletVersion: number; next?: true }
  | { kind: "blackjackRoomStart" | "blackjackRoomLeave" | "blackjackRoomNext"; id: string; round: number }
  | { kind: "blackjackRoomMove"; id: string; round: number; turn: number; move: BlackjackMove; walletVersion: number };

export function isBlackjackRoomCommand(command: { kind: string }): command is BlackjackRoomCommand {
  return command.kind.startsWith("blackjackRoom");
}

export type BlackjackSeat = {
  memberId: string;
  stake?: number;
  nextStake?: number;
  walletChangeCents?: number;
  player?: BlackjackPlayer;
  result?: BlackjackResult;
  left?: true;
  autoStood?: true;
};

export type BlackjackRoom = {
  id: string;
  creatorId: string;
  hostId: string;
  round: number;
  state: "waiting" | "playing" | "finished";
  seats: BlackjackSeat[];
  updatedAt: number;
  turn: number;
  deadline?: number;
  deck?: BlackjackCard[];
  dealer?: BlackjackCard[];
  lastMove?: { turn: number; memberId: string; move: BlackjackMove };
};

type LobbyRoom = Pick<BlackjackRoom, "id" | "hostId" | "round" | "state"> & { count: number; betting: number };
export type BlackjackRoomView = {
  maxStake: number;
  stakeLimit: number;
  open: LobbyRoom[];
  own?: Pick<BlackjackRoom, "id" | "hostId" | "round" | "state" | "turn" | "deadline"> & {
    seats: { memberId: string; stake?: number; left?: boolean; hands: { stake: number; cards: BlackjackCard[] }[]; netCents?: number }[];
    dealer: BlackjackCard[];
    activeMemberId?: string;
    handIndex?: number;
    canDouble: boolean;
    canSplit: boolean;
    nextStake?: number;
    result?: BlackjackResult;
  };
};

export function currentBlackjackSeat(room: BlackjackRoom) {
  return room.seats.find(seat => seat.player && blackjackHandIndex(seat.player) >= 0);
}

export function activeBlackjackRoom(rooms: BlackjackRoom[] | undefined, memberId: string) {
  return rooms?.find(room => room.state !== "finished" && room.seats.some(seat => seat.memberId === memberId));
}
