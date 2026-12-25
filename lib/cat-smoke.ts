export const smokeSymbols = ["star", "moon", "bell"] as const;
export type SmokeSymbol = typeof smokeSymbols[number];
export const smokeLabels: Record<SmokeSymbol, string> = { star: "Sao", moon: "Trăng", bell: "Chuông" };
export const smokeSetsToWin = 2;
export const smokeMaxLaps = 6;
export const smokeMaxLevel = 3;

export type SmokeScore = { memberId: string; sets: number; pieces: Record<SmokeSymbol, number>; fan: boolean };
export type SmokeRound = {
  kind: "meo-xi-khoi";
  turn: string;
  lap: number;
  boxes: Record<SmokeSymbol, number>;
  scores: SmokeScore[];
  last?: { symbol: SmokeSymbol; outcome: "got" | "smoke" };
};

export function startSmokeRound(seats: string[], turn: string): SmokeRound {
  return {
    kind: "meo-xi-khoi", turn, lap: 1, boxes: { star: 0, moon: 0, bell: 0 },
    scores: seats.map(memberId => ({ memberId, sets: 0, pieces: { star: 0, moon: 0, bell: 0 }, fan: true })),
  };
}

export function openSmokeBox(round: SmokeRound, score: SmokeScore, symbol: SmokeSymbol,
  useFan: boolean, draw: (count: number) => number) {
  if (useFan) score.fan = false;
  const level = useFan ? 0 : round.boxes[symbol];
  const burst = level > 0 && draw(4) < level;
  round.last = { symbol, outcome: burst ? "smoke" : "got" };
  if (burst) {
    round.boxes[symbol] = 0;
    const lost = score.pieces[symbol] > 0;
    if (lost) score.pieces[symbol]--;
    return `Hộp ${smokeLabels[symbol]} xì khói${lost ? " · Mất 1 mảnh" : ""}`;
  }
  round.boxes[symbol] = Math.min(level + 1, smokeMaxLevel);
  const count = level === smokeMaxLevel ? 2 : 1;
  score.pieces[symbol] += count;
  if (smokeSymbols.every(piece => score.pieces[piece] > 0)) {
    for (const piece of smokeSymbols) score.pieces[piece]--;
    score.sets++;
    return `Đã ghép bộ thứ ${score.sets}`;
  }
  return `Nhặt được ${count} mảnh ${smokeLabels[symbol]}`;
}

export function compareSmokeScores(a: SmokeScore, b: SmokeScore) {
  const pieces = (score: SmokeScore) => smokeSymbols.reduce((total, symbol) => total + score.pieces[symbol], 0);
  return b.sets - a.sets || pieces(b) - pieces(a);
}
