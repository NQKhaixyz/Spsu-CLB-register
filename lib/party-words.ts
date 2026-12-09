import words from "./party-word-data.json";

const starters = ["học sinh", "mặt trời", "bạn bè", "bông hoa", "con mèo", "sân trường"] as const;
const additionalWords = [
  "hoa hòe", "hoa phượng", "hoa sữa", "hoa quỳnh", "hoa bưởi", "hoa đào",
  "hoa mai", "hoa súng", "hoa cúc", "hoa lan", "hoa ly", "hoa mộc",
  "hoa sim", "hoa mận", "hoa ban", "hoa gạo", "hoa cải", "hoa cau",
  "hoa xoan", "hoa xoài", "hoa dại", "hoa nở", "hoa tươi", "hoa khô", "hoa giả",
  "nhau thai", "giúp nhau", "thai kỳ", "thai sản", "sóc nâu", "cánh cụt",
];
const normalizeWordSpelling = (phrase: string) => phrase.replace(/(^| )hoè(?= |$)/gu, "$1hòe");
let dictionary: Map<string, string[]> | undefined;

export function normalizePartyWord(text: string) {
  const phrase = text.normalize("NFC").toLocaleLowerCase("vi").trim().replace(/\s+/gu, " ");
  return normalizeWordSpelling(phrase);
}

export function partyStartingWord(draw: (count: number) => number) {
  return starters[draw(starters.length)];
}

export function partyWordChoices(lead: string) {
  if (!dictionary) {
    dictionary = new Map();
    for (const phrase of new Set([...words, ...additionalWords].map(normalizeWordSpelling))) {
      const start = phrase.split(" ")[0];
      const choices = dictionary.get(start);
      if (choices) choices.push(phrase);
      else dictionary.set(start, [phrase]);
    }
  }
  return dictionary.get(lead) ?? [];
}
