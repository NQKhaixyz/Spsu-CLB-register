const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
const suits = ["spades", "hearts", "clubs", "diamonds"] as const;
export type BlackjackCard = { rank: typeof ranks[number]; suit: typeof suits[number] };

export const BLACKJACK_MOVES = ["hit", "stand", "double", "split"] as const;
export type BlackjackMove = typeof BLACKJACK_MOVES[number];
export type BlackjackCommand =
  | { kind: "blackjackStart"; id: string; stake: number; walletVersion: number }
  | { kind: "blackjackMove"; id: string; turn: number; move: BlackjackMove; walletVersion: number };

export const BLACKJACK_WIN_RETURN = 2;
export const BLACKJACK_NATURAL_RETURN = 2.5;

type Hand = { cards: BlackjackCard[]; stake: number };
type PlayingHand = Hand & { complete?: true };
type HandOutcome = "blackjack" | "win" | "push" | "loss" | "bust";
export type BlackjackPlayer = {
  id: string;
  stake: number;
  hands: PlayingHand[];
  moves: BlackjackMove[];
  walletChangeCents: number;
};
export type BlackjackRound = BlackjackPlayer & { deck: BlackjackCard[]; dealer: BlackjackCard[] };
export type BlackjackResult = {
  id: string;
  stake: number;
  at: number;
  dealer: BlackjackCard[];
  hands: (Hand & { outcome: HandOutcome; payoutCents: number })[];
  payoutCents: number;
  netCents: number;
  walletChangeCents: number;
  loanRepaymentCents?: number;
  autoStood?: true;
};
export type BlackjackView = {
  maxStake: number;
  active?: {
    id: string;
    turn: number;
    dealerUpCard: BlackjackCard;
    hands: Hand[];
    handIndex: number;
    canDouble: boolean;
    canSplit: boolean;
  };
  recent: BlackjackResult[];
};

export function shuffleBlackjackDeck(drawIndex: (count: number) => number, decks = 1): BlackjackCard[] {
  const deck = Array.from({ length: decks }, () => suits.flatMap(suit => ranks.map(rank => ({ rank, suit })))).flat();
  for (let index = deck.length - 1; index > 0; index--) {
    const other = drawIndex(index + 1);
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
}

export function blackjackValue(cards: readonly BlackjackCard[]) {
  let total = 0;
  let aces = 0;
  for (const { rank } of cards) {
    if (rank === "A") {
      aces++;
      total++;
    } else {
      total += Math.min(ranks.indexOf(rank) + 1, 10);
    }
  }
  const soft = aces > 0 && total <= 11;
  return { total: soft ? total + 10 : total, soft };
}

function natural(cards: readonly BlackjackCard[]) {
  return cards.length === 2 && blackjackValue(cards).total === 21;
}

function takeCard(deck: BlackjackCard[]) {
  const card = deck.shift();
  if (!card) throw new Error("Bộ bài Blackjack không còn lá để chia");
  return card;
}

export function dealBlackjack(id: string, stake: number, deck: BlackjackCard[]): BlackjackRound {
  const table = dealBlackjackTable(id, [stake], deck);
  return { ...table.players[0], deck: table.deck, dealer: table.dealer };
}

export function dealBlackjackTable(id: string, stakes: number[], cards: BlackjackCard[]) {
  const deck = [...cards];
  const first = stakes.map(() => takeCard(deck));
  const dealer = [takeCard(deck)];
  const hands = first.map(card => [card, takeCard(deck)]);
  dealer.push(takeCard(deck));
  const dealerNatural = natural(dealer);
  const players: BlackjackPlayer[] = hands.map((cards, index) => {
    const stake = stakes[index];
    return { id, stake, hands: [{ stake, cards, complete: dealerNatural || natural(cards) ? true : undefined }],
      moves: [], walletChangeCents: 0 };
  });
  return { deck, dealer, players };
}

export function blackjackHandIndex(round: BlackjackPlayer) {
  return round.hands.findIndex(hand => !hand.complete);
}

export function blackjackOptions(round: BlackjackPlayer) {
  const hand = round.hands[blackjackHandIndex(round)];
  const canDouble = hand?.cards.length === 2;
  return { canDouble, canSplit: canDouble && round.hands.length === 1 && hand.cards[0].rank === hand.cards[1].rank };
}

export function playBlackjack(round: BlackjackPlayer, move: BlackjackMove, deck: BlackjackCard[]) {
  const hand = round.hands[blackjackHandIndex(round)];
  if (move === "split") {
    const splitAces = hand.cards[0].rank === "A";
    round.hands = hand.cards.map(card => {
      const cards = [card, takeCard(deck)];
      return { cards, stake: hand.stake, complete: splitAces || blackjackValue(cards).total === 21 ? true : undefined };
    });
  } else {
    if (move === "double") hand.stake *= 2;
    if (move !== "stand") hand.cards.push(takeCard(deck));
    if (move !== "hit" || blackjackValue(hand.cards).total >= 21) hand.complete = true;
  }
  round.moves.push(move);
}

export function blackjackTotalStake(round: BlackjackPlayer) {
  return round.hands.reduce((total, hand) => total + hand.stake, 0);
}

export function resolveBlackjack(
  round: BlackjackRound, at: number, centsPerCredit: number,
): Omit<BlackjackResult, "walletChangeCents" | "loanRepaymentCents"> {
  completeBlackjackDealer(round.dealer, round.deck, [round]);
  return blackjackResult(round, round.dealer, at, centsPerCredit);
}

export function completeBlackjackDealer(dealer: BlackjackCard[], deck: BlackjackCard[], players: readonly BlackjackPlayer[]) {
  if (natural(dealer) || !players.some(player => !playerHasNatural(player) &&
      player.hands.some(hand => blackjackValue(hand.cards).total <= 21))) return;
  while (blackjackValue(dealer).total < 17) dealer.push(takeCard(deck));
}

function playerHasNatural(player: BlackjackPlayer) {
  return player.hands.length === 1 && natural(player.hands[0].cards);
}

export function blackjackResult(
  round: BlackjackPlayer, dealer: BlackjackCard[], at: number, centsPerCredit: number,
): Omit<BlackjackResult, "walletChangeCents" | "loanRepaymentCents"> {
  const playerNatural = playerHasNatural(round);
  const dealerNatural = natural(dealer);
  const dealerValue = blackjackValue(dealer).total;
  const hands = round.hands.map(({ cards, stake }) => {
    const total = blackjackValue(cards).total;
    let outcome: HandOutcome;
    if (total > 21) outcome = "bust";
    else if (playerNatural) outcome = dealerNatural ? "push" : "blackjack";
    else if (dealerNatural) outcome = "loss";
    else if (dealerValue > 21 || total > dealerValue) outcome = "win";
    else outcome = total === dealerValue ? "push" : "loss";
    const returned = outcome === "blackjack" ? BLACKJACK_NATURAL_RETURN : outcome === "win" ? BLACKJACK_WIN_RETURN : outcome === "push" ? 1 : 0;
    return { cards, stake, outcome, payoutCents: stake * (returned * centsPerCredit) };
  });
  const payoutCents = hands.reduce((total, hand) => total + hand.payoutCents, 0);
  return { id: round.id, stake: round.stake, at, dealer, hands,
    payoutCents, netCents: payoutCents - blackjackTotalStake(round) * centsPerCredit };
}
