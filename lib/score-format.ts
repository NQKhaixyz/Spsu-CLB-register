const scoreNumber = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 10 });

export function formatScore(value: number) {
  return scoreNumber.format(value);
}

export function roundBoardScore(value: number) {
  const magnitude = Math.round(Math.abs(value) * 4) / 4;
  return value < 0 && magnitude !== 0 ? -magnitude : magnitude;
}

export function formatBoardScore(value: number) {
  return formatScore(roundBoardScore(value));
}

export function formatSignedBoardScore(value: number) {
  const rounded = roundBoardScore(value);
  return (rounded > 0 ? "+" : "") + formatScore(rounded);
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
