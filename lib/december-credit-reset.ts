import { rulesFor, type Club, type Rule } from "./club";
import type { MonthlyCreditAward } from "./credit-exchange";
import { restoreStartingCreditBalances } from "./games";

const month = "2026-12";

export type DecemberCreditReset = {
  at: number;
  wallets: number;
  awards: MonthlyCreditAward[];
  previousRule?: Rule;
};

export function resetDecemberCredits(club: Club, at: number): DecemberCreditReset {
  if (club.decemberCreditReset) return club.decemberCreditReset;
  const awards = (club.monthlyCreditAwards ?? []).filter(award => award.month === month);
  club.monthlyCreditAwards = (club.monthlyCreditAwards ?? []).filter(award => award.month !== month);
  for (const receipt of club.games?.exchangeReceipts ?? []) {
    if ("spentCents" in receipt && receipt.month === month && receipt.refundedAt === undefined) receipt.resetAt = at;
  }
  const previousRule = club.rules.find(rule => rule.month === month);
  const rule: Rule = { ...rulesFor(club, month), month, C: 0.5, E: 0.5, F: 0.25 };
  club.rules = [...club.rules.filter(rule => rule.month !== month), rule];
  const wallets = restoreStartingCreditBalances(club, at);
  const receipt = { at, wallets, awards, previousRule };
  club.decemberCreditReset = receipt;
  return receipt;
}
