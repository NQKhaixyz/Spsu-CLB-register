export type EmphasisStyle = "bold" | "italic" | "both";
export type WorkEmphasis = [from: number, to: number, style: EmphasisStyle][];
export type WorkTextValue = { text: string; emphasis?: WorkEmphasis };

export function appendEmphasis(ranges: WorkEmphasis, from: number, to: number, style: EmphasisStyle) {
  const previous = ranges.at(-1);
  if (previous && previous[1] === from && previous[2] === style) previous[1] = to;
  else ranges.push([from, to, style]);
}

// Offsets refer to the original JS string, before the assignment/Form validators trim it.
export function parseWorkEmphasis(rawText: unknown, input: unknown): WorkEmphasis | undefined {
  if (input === undefined || input === null) return;
  const invalid = () => new Error("Định dạng chữ không khớp với nội dung");
  if (typeof rawText !== "string" || !Array.isArray(input) || input.length > rawText.length) throw invalid();
  const left = rawText.length - rawText.trimStart().length;
  const right = rawText.trimEnd().length;
  const ranges: WorkEmphasis = [];
  let previousEnd = 0;
  for (const item of input) {
    if (!Array.isArray(item) || item.length !== 3) throw invalid();
    const [from, to, style] = item;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < previousEnd || to <= from || to > rawText.length ||
      (style !== "bold" && style !== "italic" && style !== "both")) throw invalid();
    previousEnd = to;
    const start = Math.max(left, from);
    const end = Math.min(right, to);
    if (start < end) appendEmphasis(ranges, start - left, end - left, style);
  }
  return ranges.length ? ranges : undefined;
}

export function workTextRuns(text: string, emphasis?: WorkEmphasis) {
  const runs: { text: string; style?: EmphasisStyle }[] = [];
  let cursor = 0;
  for (const [from, to, style] of emphasis ?? []) {
    if (cursor < from) runs.push({ text: text.slice(cursor, from) });
    runs.push({ text: text.slice(from, to), style });
    cursor = to;
  }
  if (cursor < text.length) runs.push({ text: text.slice(cursor) });
  return runs;
}
