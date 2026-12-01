const scoreNumber = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 10 });
const boardScoreNumber = new Intl.NumberFormat("en-US", { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatScore(value: number) {
  return scoreNumber.format(value);
}

export function formatBoardScore(value: number) {
  return boardScoreNumber.format(Math.abs(value) < 0.005 ? 0 : value);
}

export const scoreInputPattern = "\\s*(?:\\d+|\\d*\\.\\d+)(?:[eE](?:\\+|-)?\\d+)?\\s*";
const scoreInput = new RegExp("^" + scoreInputPattern + "$");

export function normalizeScoreInput(value: string) {
  return value.replaceAll(",", ".");
}

export function parseScoreInput(value: unknown) {
  if (typeof value !== "string") return NaN;
  const text = normalizeScoreInput(value);
  return scoreInput.test(text) ? Number(text) : NaN;
}
