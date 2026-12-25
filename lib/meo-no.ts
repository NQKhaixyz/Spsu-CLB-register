export const meoNoLaps = 7;
export const meoNoGoal = 9;
export const meoNoTurnMs = 30_000;

export const meoNoCards = {
  corn: { label: "Bắp vàng", icon: "🌽", copies: 12, points: 2 },
  butter: { label: "Bắp bơ", icon: "🧈", copies: 8, points: 3 },
  rain: { label: "Mưa bắp", icon: "✨", copies: 4, points: 1 },
  left: { label: "Nổ lan trái", icon: "💥", copies: 4, points: 0 },
  right: { label: "Nổ lan phải", icon: "💥", copies: 4, points: 0 },
} as const;

export type MeoNoCard = keyof typeof meoNoCards;
export type MeoNoScore = { memberId: string; basket: number; saved: number };
export type MeoNoRound = {
  kind: "meo-no";
  turn: string;
  lap: number;
  deck: MeoNoCard[];
  scores: MeoNoScore[];
  last?: { card: MeoNoCard; memberId: string; lost: { memberId: string; amount: number }[] };
};

export const meoNoCardDeck = (Object.keys(meoNoCards) as MeoNoCard[]).flatMap(card =>
  Array.from({ length: meoNoCards[card].copies }, () => card));

export function meoNoIsBurst(card: MeoNoCard) {
  return card === "left" || card === "right";
}

export function drawMeoNoCard(round: MeoNoRound, score: MeoNoScore, active: readonly string[]) {
  const card = round.deck.pop();
  if (!card) return;
  const lost: NonNullable<MeoNoRound["last"]>["lost"] = [];
  if (meoNoIsBurst(card)) {
    const position = active.indexOf(score.memberId);
    const neighbor = active[(position + (card === "left" ? -1 : 1) + active.length) % active.length];
    for (const player of round.scores) if (player.memberId === score.memberId || player.memberId === neighbor) {
      if (player.basket) lost.push({ memberId: player.memberId, amount: player.basket });
      player.basket = 0;
    }
  } else if (card === "rain") {
    for (const player of round.scores) if (active.includes(player.memberId)) player.basket += meoNoCards.rain.points;
  } else score.basket += meoNoCards[card].points;
  round.last = { card, memberId: score.memberId, lost };
  return card;
}
