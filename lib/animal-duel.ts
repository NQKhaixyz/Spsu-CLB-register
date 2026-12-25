export const animalDuelLives = 3;
export const animalDuelCapacity = 3;
export const animalDuelMaxRounds = 10;
export const animalDuelRoundMs = 25_000;
export const animalDuelBurstDamage = 2;
export const animalDuelAnimals = ["🐱", "🐰", "🦊", "🐼", "🐹"] as const;

export type AnimalDuelMove = { action: "charge" | "guard" | "burst" } | { action: "shoot"; target: string };
type AnimalDuelChoice = { memberId: string; move: AnimalDuelMove };
export type AnimalDuelFighter = { memberId: string; animal: typeof animalDuelAnimals[number]; lives: number; ammo: number };
type AnimalDuelResolution = {
  memberId: string; move: AnimalDuelMove | { action: "wait" }; damage: number; blocked: number;
};
export type AnimalDuelRound = {
  kind: "dau-thu";
  number: number;
  fighters: AnimalDuelFighter[];
  choices: AnimalDuelChoice[];
  previous?: { number: number; moves: AnimalDuelResolution[] };
};

export const animalDuelLabels: Record<AnimalDuelResolution["move"]["action"], string> = {
  charge: "Nạp hạt", guard: "Chắn", shoot: "Bắn hạt", burst: "Bắn dồn", wait: "Hết giờ",
};

export function startAnimalDuelRound(ids: readonly string[]): AnimalDuelRound {
  return { kind: "dau-thu", number: 1, choices: [], fighters: ids.map((memberId, index) => ({
    memberId, animal: animalDuelAnimals[index % animalDuelAnimals.length], lives: animalDuelLives, ammo: 0,
  })) };
}

export function animalDuelLiving(round: AnimalDuelRound, active: readonly string[]) {
  return round.fighters.filter(fighter => fighter.lives > 0 && active.includes(fighter.memberId));
}

export function animalDuelMove(value: string | undefined): AnimalDuelMove | undefined {
  if (value === "charge" || value === "guard" || value === "burst") return { action: value };
  if (value?.startsWith("shoot:") && value.length > 6) return { action: "shoot", target: value.slice(6) };
}

export function animalDuelCanPlay(move: AnimalDuelMove, player: AnimalDuelFighter, fighters: readonly AnimalDuelFighter[]) {
  switch (move.action) {
    case "charge": return player.ammo < animalDuelCapacity;
    case "guard": return true;
    case "burst": return player.ammo === animalDuelCapacity;
    case "shoot": return player.ammo > 0 && move.target !== player.memberId && fighters.some(row => row.memberId === move.target);
  }
}

export function animalDuelBotMove(bot: AnimalDuelFighter, opponents: readonly AnimalDuelFighter[], draw: (count: number) => number): AnimalDuelMove {
  if (bot.ammo === animalDuelCapacity) return { action: "burst" };
  const target = opponents[draw(opponents.length)];
  if (target.ammo > 0 && draw(4) === 0) return { action: "guard" };
  if (bot.ammo > 0 && (target.lives === 1 || draw(3) !== 0)) return { action: "shoot", target: target.memberId };
  return { action: "charge" };
}

export function resolveAnimalDuelRound(round: AnimalDuelRound, fighters: readonly AnimalDuelFighter[]) {
  const choices = new Map(round.choices.map(({ memberId, move }) => [memberId, move]));
  const hits = new Map<string, number>();
  const hit = (id: string, amount: number) => hits.set(id, (hits.get(id) ?? 0) + amount);
  for (const fighter of fighters) {
    const move = choices.get(fighter.memberId);
    if (move?.action === "charge") fighter.ammo++;
    if (move?.action === "shoot") {
      fighter.ammo--;
      hit(move.target, 1);
    }
    if (move?.action === "burst") {
      fighter.ammo = 0;
      for (const rival of fighters) if (rival !== fighter) hit(rival.memberId, animalDuelBurstDamage);
    }
  }
  const moves: AnimalDuelResolution[] = fighters.map(fighter => {
    const move = choices.get(fighter.memberId) ?? { action: "wait" };
    const incoming = hits.get(fighter.memberId) ?? 0;
    const blocked = Number(move.action === "guard" && incoming > 0);
    const damage = Math.min(fighter.lives, incoming - blocked);
    fighter.lives -= damage;
    return { memberId: fighter.memberId, move, damage, blocked };
  });
  round.previous = { number: round.number, moves };
  round.choices = [];
}

export function animalDuelWinners(fighters: readonly AnimalDuelFighter[]) {
  const high = [...fighters].sort((a, b) => b.lives - a.lives || b.ammo - a.ammo)[0];
  return high ? fighters.filter(fighter => fighter.lives === high.lives && fighter.ammo === high.ammo)
    .map(fighter => fighter.memberId) : [];
}
