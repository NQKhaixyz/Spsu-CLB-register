import words from "./party-word-data.json";

const starters = ["học sinh", "mặt trời", "bạn bè", "bông hoa", "con mèo", "sân trường"] as const;
let dictionary: Map<string, string[]> | undefined;

export function normalizePartyWord(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("vi").trim().replace(/\s+/gu, " ");
}

export function partyStartingWord(draw: (count: number) => number) {
  return starters[draw(starters.length)];
}

export function partyWordChoices(lead: string) {
  if (!dictionary) {
    dictionary = new Map();
    for (const phrase of words) {
      const start = phrase.split(" ")[0];
      const choices = dictionary.get(start);
      if (choices) choices.push(phrase);
      else dictionary.set(start, [phrase]);
    }
  }
  return dictionary.get(lead) ?? [];
}
