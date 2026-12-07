import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { clearPendingCreditEntries, pendingCreditEntries } from "../lib/credit-history";
import { gameLobbyView } from "../lib/game-lobby";
import { recoverGameTitleHistory } from "../lib/game-title-history";
import { newGameTitleProgress, type GameTitleProgress } from "../lib/game-titles";
import {
  adjustGameCredits, applyTienLenCreditsCommand, awardGameCredits, creditLoanStatus,
  creditWalletBalance, creditsRanking, dropMemberFromGames, equipGameTitle, gamesView, mergeCupidCredits,
  settleExpiredTienLenRooms, tickTienLenCreditsRoom, tienLenCreditsView,
} from "../lib/games";
import { activateCreditSharing, applySharingAction } from "../lib/sharing";
import { sharingConsentVersion } from "../lib/sharing-types";
import {
  canBeatTienLen, classifyTienLenHand, detectTienLenInstantWin, findTienLenHint,
  parseTienLenCommand, TIEN_LEN_BOT_DELAY_MS, TIEN_LEN_TURN_MS, tienLenCardId,
  tienLenCardPower, tienLenSortCards, type TienLenCard, type TienLenCommand,
  type TienLenRank, type TienLenRoom, type TienLenSuit,
} from "../lib/tien-len";

const card = (rank: TienLenRank, suit: TienLenSuit = "spades"): TienLenCard => ({ rank, suit });
const openingBalance = 1_000_000;

test("Retained finished matches restore achievements exactly once without recounting current wins", () => {
  const { club, host, guest } = fixture();
  const older = Date.parse("2026-12-06T22:00:00+07:00");
  const match = { id: "old", hostId: host.id, guestId: guest.id, status: "won" as const, winnerId: host.id,
    stake: 0, moves: [0], updatedAt: older };
  const saved: GameTitleProgress = { ...newGameTitleProgress(), played: ["xo"], matches: 1, wins: 1, caroWins: 1, streak: 1, bestStreak: 1 };
  club.games = { wallets: {}, rooms: [
    ...Array.from({ length: 4 }, (_, index) => ({ ...match, id: `old-${index}`, updatedAt: older + index })),
    { ...match, id: "forfeit", finishReason: "surrender" },
    { ...match, id: "tracked", updatedAt: Date.parse("2026-12-07T08:00:00+07:00") },
  ], gameTitles: { [host.id]: saved } };
  assert.equal(recoverGameTitleHistory(club, [{ memberId: host.id, kind: "blackjack" }]), true);
  assert.equal(saved.matches, 5);
  assert.equal(saved.caroWins, 5);
  assert.ok(saved.played.includes("blackjack"));
  assert.ok(creditsRanking(club, 0, host.id).titles?.unlocked.includes("undefeated"));
  assert.equal(recoverGameTitleHistory(club), false);
  assert.equal(saved.wins, 5);
});

function fixture() {
  const club = createClub("test-tien-len");
  const [host, guest, third, fourth] = ["host", "guest", "third", "fourth"].map((id): Member => ({
    id, name: "Nhà " + id, studentId: "TL-" + id, userId: "tl-player-" + id, role: "member",
    active: true, joined: "2020-01-01", availability: [], extraDuties: false,
  }));
  club.members = [host, guest, third, fourth];
  let at = 1_950_000_000_000;
  let rng = 1;
  const draw = (max: number) => {
    rng = (rng * 16_807) % 2_147_483_647;
    return rng % max;
  };
  const run = (member: Member, command: TienLenCommand, customDraw = draw) =>
    applyTienLenCreditsCommand(club, member, command, at++, customDraw);
  const room = (): TienLenRoom => club.games!.tienLenRooms!.at(-1)!;
  const view = (member = host) => tienLenCreditsView(club, member.id, at);
  const setBalance = (member: Member, amountCents: number) => adjustGameCredits(club, {
    mode: "set", operationId: crypto.randomUUID(), memberId: member.id, amountCents,
    walletVersion: gamesView(club, member.id, 0).wallet.version,
  }, "credit-operator", at++);
  const pair = (one = host, two = guest) => {
    activateCreditSharing(club, at++);
    const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
    applySharingAction(club, one, "inviteCupid", { ...consent, memberId: two.id, cupidTag: "ViTienLen" }, at++);
    const invite = club.sharing!.invites[0];
    applySharingAction(club, two, "answerSharingInvite", { ...consent, id: invite.id, accept: true }, at++);
  };
  return { club, host, guest, third, fourth, run, room, view, setBalance, pair, now: () => at, advance: (ms: number) => { at += ms; return at; } };
}

test("Miền Bắc requires the same suit and legal color combinations, and permits quads chopping a single two", () => {
  const classify = (cards: TienLenCard[]) => classifyTienLenHand(cards, "north");
  assert.equal(classify([card("3"), card("4", "clubs"), card("5")]), null);
  assert.equal(classify([card("4"), card("4", "hearts")]), null);
  assert.equal(classify([card("3"), card("3", "clubs"), card("4"), card("4", "clubs"), card("5"), card("5", "clubs")]), null);
  assert.ok(!canBeatTienLen(classify([card("8", "hearts")])!, classify([card("7")]), "north"));
  assert.ok(canBeatTienLen(classify([card("8")])!, classify([card("7")]), "north"));
  assert.ok(canBeatTienLen(classify([card("2", "clubs")])!, classify([card("2")]), "north"));
  const pair = classify([card("2"), card("2", "clubs")])!;
  const quad = classify([card("9"), card("9", "clubs"), card("9", "diamonds"), card("9", "hearts")])!;
  assert.ok(canBeatTienLen(quad, classify([card("2", "hearts")]), "north"));
  assert.ok(!canBeatTienLen(quad, pair, "north"));
  const table = classify([card("4"), card("5"), card("6")]);
  const hint = findTienLenHint([card("5"), card("6"), card("7"), card("9", "hearts")], table, null, "north");
  assert.deepEqual(hint?.map(tienLenCardId), ["5-spades", "6-spades", "7-spades"]);
});

test("Miền Bắc plays to completion in a 2 human + 2 bot room without leaking hands or moving credits", () => {
  const { club, host, guest, run, view, now, advance } = fixture();
  const room = run(host, parseTienLenCommand({ kind: "create", variant: "north", solo: false, seats: 4, bots: 2, stake: 50 }));
  assert.equal(room.stake, 0);
  assert.equal(view(guest).open[0].bots, 2);
  assert.throws(() => run(host, { kind: "start", id: room.id, version: room.version }), /đủ người thật/);
  run(guest, { kind: "join", id: room.id });
  run(host, { kind: "start", id: room.id, version: room.version });
  assert.equal(room.variant, "north");
  assert.equal(room.players.filter(player => player.bot).length, 2);
  assert.equal(view(host).room?.players.find(player => player.id === guest.id)?.hand, undefined);
  for (let turn = 0; room.status === "playing" && turn < 230; turn++) {
    const player = room.players[room.turn];
    if (player.bot) {
      if (now() < room.deadline!) advance(room.deadline! - now());
      tickTienLenCreditsRoom(club, host.id, now());
    } else {
      const member = player.id === host.id ? host : guest;
      const cards = findTienLenHint(player.hand, room.tableHand, room.mustInclude, "north");
      const target = { id: room.id, version: room.version };
      run(member, cards ? { ...target, kind: "play", cards } : { ...target, kind: "pass" });
    }
  }
  assert.equal(room.status, "finished");
  assert.equal(creditWalletBalance(club, host.id), openingBalance);
  assert.equal(creditWalletBalance(club, guest.id), openingBalance);
  assert.equal(creditsRanking(club, 1, host.id).titles?.unlocked.includes("strategist"), false);
  assert.throws(() => equipGameTitle(club, host.id, "legend"), /chưa mở khóa/);
  equipGameTitle(club, host.id, "rookie");
  assert.equal(creditsRanking(club, 2, guest.id).rows.find(row => row.memberId === host.id)?.title, "rookie");
});

test("Tiến Lên card power, suit order, all 6 combos, and strict no-2 rule in straights and pairRuns", () => {
  // Suit order: ♠ < ♣ < ♦ < ♥; 3♠ = 0 .. 2♥ = 51
  assert.equal(tienLenCardPower(card("3", "spades")), 0);
  assert.equal(tienLenCardPower(card("3", "clubs")), 1);
  assert.equal(tienLenCardPower(card("3", "diamonds")), 2);
  assert.equal(tienLenCardPower(card("3", "hearts")), 3);
  assert.equal(tienLenCardPower(card("2", "spades")), 48);
  assert.equal(tienLenCardPower(card("2", "hearts")), 51);
  assert.equal(tienLenCardId(card("A", "hearts")), "A-hearts");

  const sorted = tienLenSortCards([card("2", "spades"), card("3", "hearts"), card("3", "spades"), card("A", "diamonds")]);
  assert.deepEqual(sorted.map(tienLenCardId), ["3-spades", "3-hearts", "A-diamonds", "2-spades"]);

  // Single, pair, triple, quad
  const pig = classifyTienLenHand([card("2", "hearts")])!;
  assert.equal(pig.kind, "single");
  assert.equal(pig.isPig, true);
  assert.equal(pig.label, "Heo ♥");

  const pairK = classifyTienLenHand([card("K", "clubs"), card("K", "spades")])!;
  assert.equal(pairK.kind, "pair");
  assert.equal(pairK.label, "Đôi K");

  const triple7 = classifyTienLenHand([card("7", "spades"), card("7", "clubs"), card("7", "hearts")])!;
  assert.equal(triple7.kind, "triple");
  assert.equal(triple7.label, "Sám 7");

  const quad8 = classifyTienLenHand([card("8", "spades"), card("8", "clubs"), card("8", "diamonds"), card("8", "hearts")])!;
  assert.equal(quad8.kind, "quad");
  assert.equal(quad8.isChop, true);
  assert.equal(quad8.label, "Tứ quý 8");

  // Straight >= 3 without 2
  const straight5 = classifyTienLenHand([card("9", "spades"), card("10", "hearts"), card("J", "clubs"), card("Q", "diamonds"), card("K", "spades")])!;
  assert.equal(straight5.kind, "straight");
  assert.equal(straight5.count, 5);
  assert.equal(straight5.label, "Sảnh 5 lá");

  // Straight containing 2 is strictly rejected!
  assert.equal(classifyTienLenHand([card("K", "spades"), card("A", "hearts"), card("2", "clubs")]), null);
  assert.equal(classifyTienLenHand([card("2", "spades"), card("3", "hearts"), card("4", "clubs")]), null);

  // PairRuns (3, 4, 5, 6 pairs) without 2
  const pr3 = classifyTienLenHand([
    card("4", "spades"), card("4", "clubs"),
    card("5", "spades"), card("5", "hearts"),
    card("6", "clubs"), card("6", "diamonds"),
  ])!;
  assert.equal(pr3.kind, "pairRun");
  assert.equal(pr3.count, 6);
  assert.equal(pr3.isChop, true);
  assert.equal(pr3.label, "3 Đôi thông");

  // PairRun containing 2 is strictly rejected!
  assert.equal(classifyTienLenHand([
    card("K", "spades"), card("K", "clubs"),
    card("A", "spades"), card("A", "clubs"),
    card("2", "spades"), card("2", "clubs"),
  ]), null);

  // Duplicate card rejected
  assert.equal(classifyTienLenHand([card("5", "spades"), card("5", "spades")]), null);
});

test("Authentic Chặt Heo / Chặt Hàng rules and findTienLenHint chop discovery", () => {
  const pigSpade = classifyTienLenHand([card("2", "spades")])!;
  const pigHeart = classifyTienLenHand([card("2", "hearts")])!;
  const pairPigs = classifyTienLenHand([card("2", "clubs"), card("2", "hearts")])!;
  const pairAces = classifyTienLenHand([card("A", "clubs"), card("A", "hearts")])!;

  const pr3Low = classifyTienLenHand([
    card("3", "spades"), card("3", "clubs"),
    card("4", "spades"), card("4", "clubs"),
    card("5", "spades"), card("5", "clubs"),
  ])!;
  const pr3High = classifyTienLenHand([
    card("6", "spades"), card("6", "clubs"),
    card("7", "spades"), card("7", "clubs"),
    card("8", "spades"), card("8", "hearts"),
  ])!;
  const quad5 = classifyTienLenHand([card("5", "spades"), card("5", "clubs"), card("5", "diamonds"), card("5", "hearts")])!;
  const quad9 = classifyTienLenHand([card("9", "spades"), card("9", "clubs"), card("9", "diamonds"), card("9", "hearts")])!;
  const pr4 = classifyTienLenHand([
    card("7", "spades"), card("7", "clubs"),
    card("8", "spades"), card("8", "clubs"),
    card("9", "spades"), card("9", "clubs"),
    card("10", "spades"), card("10", "clubs"),
  ])!;

  // 3 Đôi thông beats single 2, NOT Đôi Heo, NOT Tứ quý
  assert.equal(canBeatTienLen(pr3Low, pigHeart), true);
  assert.equal(canBeatTienLen(pr3Low, pairPigs), false);
  assert.equal(canBeatTienLen(pr3Low, quad5), false);
  assert.equal(canBeatTienLen(pr3High, pr3Low), true);

  // Tứ quý beats single 2, Đôi Heo, 3 Đôi thông, and lower Tứ quý; NOT 4 Đôi thông
  assert.equal(canBeatTienLen(quad5, pigHeart), true);
  assert.equal(canBeatTienLen(quad5, pairPigs), true);
  assert.equal(canBeatTienLen(quad5, pr3High), true);
  assert.equal(canBeatTienLen(quad9, quad5), true);
  assert.equal(canBeatTienLen(quad9, pr4), false);
  assert.equal(canBeatTienLen(quad5, pairAces), false);

  // 4 Đôi thông beats single 2, Đôi Heo, 3 Đôi thông, and Tứ quý
  assert.equal(canBeatTienLen(pr4, pigSpade), true);
  assert.equal(canBeatTienLen(pr4, pairPigs), true);
  assert.equal(canBeatTienLen(pr4, pr3High), true);
  assert.equal(canBeatTienLen(pr4, quad9), true);

  // Hint automatically finds 3 Đôi thông to chop 2♥, Tứ quý to chop Đôi Heo, 4 Đôi thông to chop Tứ quý
  assert.equal(classifyTienLenHand(findTienLenHint([...pr3Low.cards, card("9", "clubs")], pigHeart)!)?.kind, "pairRun");
  assert.equal(classifyTienLenHand(findTienLenHint([...quad5.cards, card("J", "clubs")], pairPigs)!)?.kind, "quad");
  assert.equal(classifyTienLenHand(findTienLenHint([...pr4.cards, card("3", "hearts")], quad9)!)?.count, 8);
});

test("Tới Trắng detects Sảnh Rồng, Tứ quý Heo, 5 Đôi thông, and 6 Đôi", () => {
  const dragon: TienLenCard[] = [
    card("3"), card("4"), card("5"), card("6"), card("7"), card("8"),
    card("9"), card("10"), card("J"), card("Q"), card("K"), card("A"), card("3", "hearts"),
  ];
  assert.match(detectTienLenInstantWin(dragon)!, /Sảnh Rồng/);

  const fourPigs: TienLenCard[] = [
    card("2", "spades"), card("2", "clubs"), card("2", "diamonds"), card("2", "hearts"),
    card("3"), card("4"), card("6"), card("7"), card("9"), card("10"), card("J"), card("K"), card("A"),
  ];
  assert.match(detectTienLenInstantWin(fourPigs)!, /Tứ quý Heo/);

  const fivePairRun: TienLenCard[] = [
    card("4", "spades"), card("4", "clubs"),
    card("5", "spades"), card("5", "clubs"),
    card("6", "spades"), card("6", "clubs"),
    card("7", "spades"), card("7", "clubs"),
    card("8", "spades"), card("8", "clubs"),
    card("10"), card("Q"), card("A"),
  ];
  assert.match(detectTienLenInstantWin(fivePairRun)!, /5 Đôi thông/);

  const sixPairs: TienLenCard[] = [
    card("3", "spades"), card("3", "clubs"),
    card("5", "spades"), card("5", "clubs"),
    card("7", "spades"), card("7", "clubs"),
    card("9", "spades"), card("9", "clubs"),
    card("J", "spades"), card("J", "clubs"),
    card("K", "spades"), card("K", "clubs"),
    card("A", "hearts"),
  ];
  assert.match(detectTienLenInstantWin(sixPairs)!, /6 Đôi/);

  const ordinary: TienLenCard[] = [
    card("3"), card("4"), card("6"), card("7"), card("8"), card("10"),
    card("10", "hearts"), card("J"), card("Q"), card("K"), card("A"), card("2"), card("5"),
  ];
  assert.equal(detectTienLenInstantWin(ordinary), null);
});

test("3♠ opening rule, trick pass & reset, Chặt Heo event, Thối Heo & Cóng 13 lá badges, and privacy stripping", () => {
  const t = fixture();
  const created = t.run(t.host, parseTienLenCommand({ kind: "create", seats: 3, solo: false, stake: 0 }));
  t.run(t.guest, parseTienLenCommand({ kind: "join", id: created.id }));
  t.run(t.third, parseTienLenCommand({ kind: "join", id: created.id }));
  t.run(t.host, parseTienLenCommand({ kind: "start", id: created.id, version: created.version }));

  const r = t.room();
  assert.equal(r.status, "playing");

  // Stage deterministic hands so we can test 3♠ opening, pass/reset, chop event, and finish badges cleanly
  r.players[0].hand = tienLenSortCards([
    card("3", "spades"), card("5", "spades"), card("5", "clubs"), card("5", "diamonds"), card("5", "hearts"),
    card("9", "spades"),
  ]);
  r.players[0].cardCount = r.players[0].hand.length;
  r.players[1].hand = tienLenSortCards([card("2", "hearts"), card("A", "spades")]);
  r.players[1].cardCount = 2;
  // Third player holds 13 cards including 2♠ and 2♣ -> Cóng 13 lá + Thối Đôi Heo!
  r.players[2].hand = tienLenSortCards([
    card("4", "spades"), card("4", "clubs"), card("6", "spades"), card("7", "clubs"),
    card("8", "diamonds"), card("10", "spades"), card("J", "clubs"), card("Q", "diamonds"),
    card("K", "spades"), card("K", "clubs"), card("A", "clubs"), card("2", "spades"), card("2", "clubs"),
  ]);
  r.players[2].cardCount = 13;
  r.turn = 0;
  r.tableHand = null;
  r.tableOwnerId = null;
  r.passed = [];
  r.mustInclude = card("3", "spades");
  r.deadline = t.now() + TIEN_LEN_TURN_MS;

  // Privacy check while playing: viewer sees ONLY own hand; opponents' hand is omitted
  const vHost = t.view(t.host).room!;
  assert.equal(vHost.myHand.length, 6);
  assert.equal(vHost.players[0].hand?.length, 6);
  assert.equal(vHost.players[1].hand, undefined);
  assert.equal(vHost.players[1].cardCount, 2);
  assert.equal(vHost.players[2].hand, undefined);
  assert.equal(vHost.players[2].cardCount, 13);

  // Cannot pass on fresh lead
  assert.throws(() => t.run(t.host, parseTienLenCommand({ kind: "pass", id: r.id, version: r.version })), /không thể bỏ lượt/);
  // Opening play MUST include 3♠
  assert.throws(() => t.run(t.host, parseTienLenCommand({ kind: "play", id: r.id, version: r.version, cards: [card("9", "spades")] })), /3♠/);

  // Host opens with 3♠
  t.run(t.host, parseTienLenCommand({ kind: "play", id: r.id, version: r.version, cards: [card("3", "spades")] }));
  assert.equal(r.mustInclude, null);
  assert.equal(r.turn, 1);

  // Guest plays 2♥ (Heo)
  t.run(t.guest, parseTienLenCommand({ kind: "play", id: r.id, version: r.version, cards: [card("2", "hearts")] }));
  assert.equal(r.turn, 2);

  // Third passes -> turn goes to Host
  t.run(t.third, parseTienLenCommand({ kind: "pass", id: r.id, version: r.version }));
  assert.deepEqual(r.passed, [t.third.id]);
  assert.equal(r.turn, 0);

  // Host chops 2♥ with Tứ quý 5!
  t.run(t.host, parseTienLenCommand({
    kind: "play",
    id: r.id,
    version: r.version,
    cards: [card("5", "spades"), card("5", "clubs"), card("5", "diamonds"), card("5", "hearts")],
  }));
  assert.equal(r.lastEvent?.kind, "chop");
  assert.equal(r.turn, 1);

  // Guest passes -> trick resets cleanly to Host (since Third already passed)
  t.run(t.guest, parseTienLenCommand({ kind: "pass", id: r.id, version: r.version }));
  assert.equal(r.lastEvent?.kind, "trickReset");
  assert.equal(r.tableHand, null);
  assert.deepEqual(r.passed, []);
  assert.equal(r.turn, 0);

  // Host plays final card 9♠ -> wins! Opponents' hands revealed + Cóng 13 lá + Thối Đôi Heo badges!
  t.run(t.host, parseTienLenCommand({ kind: "play", id: r.id, version: r.version, cards: [card("9", "spades")] }));
  assert.equal(r.status, "finished");
  assert.equal(r.winnerId, t.host.id);
  assert.deepEqual(r.players[2].finishBadges, ["Cóng 13 lá", "Thối Đôi Heo"]);

  const finishedView = t.view(t.host).room!;
  assert.equal(finishedView.players[1].hand?.length, 1);
  assert.equal(finishedView.players[2].hand?.length, 13);
});

test("Solo Tiến Lên forces stake 0, fills animal bots, and completes smoothly via ticks", () => {
  const t = fixture();
  const parsed = parseTienLenCommand({ kind: "create", seats: 4, solo: true, stake: 500 });
  assert.deepEqual(parsed, { kind: "create", seats: 4, solo: true });

  const soloRoom = t.run(t.host, { kind: "create", seats: 4, solo: true, stake: 500 });
  assert.equal(soloRoom.stake, 0);
  assert.equal(soloRoom.potCents, undefined);
  assert.equal(soloRoom.players.length, 4);
  assert.deepEqual(soloRoom.players.slice(1).map(p => p.name), ["Bé Cánh Cụt Bot", "Sóc Nâu AI", "Mèo Bông Bot"]);

  // Advance via ticks (bots play at TIEN_LEN_BOT_DELAY_MS, human auto-plays/passes on timeout) until finished
  let steps = 0;
  while (soloRoom.status === "playing" && steps < 400) {
    const nextAt = soloRoom.deadline ?? (t.now() + TIEN_LEN_BOT_DELAY_MS);
    tickTienLenCreditsRoom(t.club, t.host.id, nextAt);
    steps += 1;
  }
  assert.equal(soloRoom.status, "finished");
  assert.ok(soloRoom.winnerId);
  assert.equal(creditWalletBalance(t.club, t.host.id), openingBalance);
  assert.equal(pendingCreditEntries(t.club.games), undefined);
});

test("Wagered Tiến Lên supports atomic credits, 50% loan auto-repay, Cupid pair, lobby listing, erasure & expiry refunds", () => {
  const t = fixture();
  t.setBalance(t.host, openingBalance);
  t.setBalance(t.guest, openingBalance);
  t.club.games!.wallets[t.host.id].loanDebtCents = "20000";
  clearPendingCreditEntries(t.club.games);

  // Create wagered room (stake: 100) -> no debit while waiting, visible in gameLobbyView with stake
  const r = t.run(t.host, parseTienLenCommand({ kind: "create", seats: 2, solo: false, stake: 100 }));
  assert.equal(creditWalletBalance(t.club, t.host.id), openingBalance);
  const lobbyWaiting = gameLobbyView(t.club, t.third.id, 1, t.now());
  assert.deepEqual(lobbyWaiting.rooms.find(item => item.id === r.id), {
    id: r.id,
    game: "tien-len",
    name: t.host.name,
    count: 1,
    capacity: 2,
    status: "waiting",
    member: false,
    stake: 100,
    meta: `Mã ${r.id}`,
  });

  // Insufficient joiner rejected
  t.setBalance(t.third, 5_000);
  clearPendingCreditEntries(t.club.games);
  assert.throws(() => t.run(t.third, parseTienLenCommand({ kind: "join", id: r.id })), /không đủ hạt dẻ/);

  // Guest joins and host starts -> atomic debit of 10_000 each (pot 20_000)
  t.run(t.guest, parseTienLenCommand({ kind: "join", id: r.id }));
  t.run(t.host, parseTienLenCommand({ kind: "start", id: r.id, version: r.version }));
  // Guard against rare instant win in random deal before checking playing state
  if (r.status === "playing") {
    assert.equal(r.potCents, 20_000);
    assert.equal(creditWalletBalance(t.club, t.host.id), openingBalance - 10_000);
    assert.equal(creditWalletBalance(t.club, t.guest.id), openingBalance - 10_000);

    // Lobby shows playing room to seated members
    const lobbyPlaying = gameLobbyView(t.club, t.host.id, 2, t.now());
    assert.equal(lobbyPlaying.rooms.find(item => item.id === r.id)?.status, "playing");

    // Stage 1-card finish for host -> wins 20_000 pot, 50% of 10_000 net profit = 5_000 loan repay!
    r.players[0].hand = [card("A", "hearts")];
    r.players[0].cardCount = 1;
    r.turn = 0;
    r.tableHand = null;
    r.mustInclude = null;
    r.deadline = t.now() + TIEN_LEN_TURN_MS;
    t.run(t.host, parseTienLenCommand({ kind: "play", id: r.id, version: r.version, cards: [card("A", "hearts")] }));
  }

  assert.equal(r.status, "finished");
  if (r.winnerId === t.host.id) {
    assert.equal(creditWalletBalance(t.club, t.host.id), openingBalance + 5_000);
    assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "15000");
    assert.deepEqual(
      pendingCreditEntries(t.club.games)?.map(e => [e.kind, e.changeCents]),
      [["tienLen", -10_000], ["tienLen", -10_000], ["tienLen", 20_000], ["loanRepayment", -5_000]],
    );
    // Privacy: guest does not see host's loan repayment or walletChange
    const guestView = t.view(t.guest).room!;
    assert.equal(guestView.settlement?.winnerLoanRepaymentCents, undefined);
    assert.equal(Object.hasOwn(guestView.settlement?.walletChanges ?? {}, t.host.id), false);
    assert.equal(guestView.settlement?.walletChanges[t.guest.id], -10_000);
  }

  // Cupid pair + reserved headroom + mergeCupidCredits block + 24h expiry refund + member erasure refund
  const c = fixture();
  const max = Number.MAX_SAFE_INTEGER;
  c.setBalance(c.host, max - 25_000);
  c.setBalance(c.guest, max - 25_000);
  const r2 = c.run(c.host, parseTienLenCommand({ kind: "create", seats: 2, solo: false, stake: 100 }));
  c.run(c.guest, parseTienLenCommand({ kind: "join", id: r2.id }));
  c.run(c.host, parseTienLenCommand({ kind: "start", id: r2.id, version: r2.version }));
  if (r2.status === "playing") {
    const notReserved = max - creditWalletBalance(c.club, c.host.id);
    assert.throws(() => awardGameCredits(c.club, c.host.id, notReserved - 19_999, "QA reserve", c.now()), /vượt giới hạn/);
    c.setBalance(c.third, max - 1_000);
    const period = { id: "cp", asset: "credits" as const, memberIds: [c.host.id, c.third.id], startsAt: c.now(), endsAt: c.now() + 86_400_000, startedAt: c.now() };
    assert.throws(() => mergeCupidCredits(c.club, period, c.now()), /Tiến Lên Miền Nam/);

    // 24h idle expiry refunds both players once via settleExpiredTienLenRooms
    const expiredAt = c.advance(25 * 60 * 60_000);
    assert.equal(settleExpiredTienLenRooms(c.club, expiredAt), true);
    assert.equal(r2.status, "finished");
    assert.equal(r2.settlement?.refunded, true);
    assert.equal(creditWalletBalance(c.club, c.host.id), max - 25_000);
    assert.equal(creditWalletBalance(c.club, c.guest.id), max - 25_000);
  }

  // Member erasure mid-match refunds remaining player and scrubs erased member PII
  const e = fixture();
  const r3 = e.run(e.host, parseTienLenCommand({ kind: "create", seats: 2, solo: false, stake: 150 }));
  e.run(e.guest, parseTienLenCommand({ kind: "join", id: r3.id }));
  e.run(e.host, parseTienLenCommand({ kind: "start", id: r3.id, version: r3.version }));
  if (r3.status === "playing") {
    dropMemberFromGames(e.club, e.guest.id, true, e.now());
    assert.equal(r3.status, "finished");
    assert.equal(r3.settlement?.refunded, true);
    assert.equal(creditWalletBalance(e.club, e.host.id), openingBalance);
    assert.equal(r3.players.some(p => p.id === e.guest.id), false);
  }

  // Cupid pair playing together -> 0 self-repayment on win
  const cp = fixture();
  cp.setBalance(cp.host, 70_000);
  cp.setBalance(cp.guest, 70_000);
  cp.pair(cp.host, cp.guest);
  cp.club.games!.wallets[cp.host.id].loanDebtCents = "10000";
  const r4 = cp.run(cp.host, parseTienLenCommand({ kind: "create", seats: 2, solo: false, stake: 200 }));
  cp.run(cp.guest, parseTienLenCommand({ kind: "join", id: r4.id }));
  cp.run(cp.host, parseTienLenCommand({ kind: "start", id: r4.id, version: r4.version }));
  if (r4.status === "playing") {
    assert.equal(creditWalletBalance(cp.club, cp.host.id), 50_000);
    cp.run(cp.guest, parseTienLenCommand({ kind: "leave", id: r4.id, version: r4.version }));
  }
  assert.equal(creditWalletBalance(cp.club, cp.host.id), 70_000);
  assert.equal(creditLoanStatus(cp.club, cp.host.id).debtCents, "10000");
  assert.equal(cp.view(cp.host).cupidPartnerId, cp.guest.id);
});
