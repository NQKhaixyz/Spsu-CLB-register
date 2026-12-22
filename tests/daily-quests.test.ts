import assert from "node:assert/strict";
import test from "node:test";
import { createClub, scoreFor, weeklyScoreFor, type Member } from "../lib/club";
import { applyAction } from "../lib/actions";
import { publishDailyQuestEvent } from "../lib/daily-quest-event";
import { settleRoundEventNotices } from "../lib/round-event-notifications";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { applyBaccaratDeal, applyBlackjackCommand, applyCityCreditsCommand, applyCoinFlip, applyCreditLoanCommand, applyDailyQuestCommand, applyGameCommand, applyLudoCreditsCommand, applyMysteryBoxCommand, applyTienLenCreditsCommand, dailyQuestsView, dropMemberFromGames, drawBlackjackDeck, trackDailyQuest } from "../lib/games";
import { applyGameChatMessage } from "../lib/game-chat";
import {
  DAILY_QUEST_GAMES,
  DAILY_QUEST_MAX_CENTS,
  DAILY_QUEST_MAX_CREDITS,
  DailyQuestError,
  dailyQuestsForDay,
  nextVietnamMidnightMs,
  parseDailyQuestCommand,
  type StoredDailyQuestState,
  vietnamDayKey,
} from "../lib/daily-quests";
import { findTienLenHint } from "../lib/tien-len";

function questFixture() {
  const club = createClub("test-daily-quests");
  const alice: Member = {
    id: "alice",
    name: "Bé Cánh Cụt",
    studentId: "DQ-001",
    userId: "user-alice",
    role: "member",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  const bob: Member = {
    id: "bob",
    name: "Chị Sóc Nâu",
    studentId: "DQ-002",
    userId: "user-bob",
    role: "member",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  const paused: Member = {
    id: "paused",
    name: "Bạn Tạm Nghỉ",
    studentId: "DQ-003",
    userId: "user-paused",
    role: "member",
    active: false,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  club.members = [alice, bob, paused];
  return { club, alice, bob, paused };
}

test("The December quest event records all completed days and caps each member at one point", () => {
  const { club, alice, bob, paused } = questFixture();
  const admin: Member = { ...alice, id: "admin", userId: club.ownerId, role: "admin" };
  club.members.push(admin);
  const identity = { userId: club.ownerId, email: "", displayName: "BĐH" };
  const firstDay = Date.parse("2026-12-01T19:00:00+07:00");
  const oneDay = 86_400_000;
  const recordTasks = (memberId: string, at: number, leaveLastChat = false) => {
    for (const { metric, target } of dailyQuestsForDay(vietnamDayKey(at))) {
      if (metric === "distinctGames") continue;
      const count = leaveLastChat && metric === "chat" ? target - 1 : target;
      for (let i = 0; i < count; i++) trackDailyQuest(club, memberId, metric, at);
    }
  };
  assert.equal(publishDailyQuestEvent(club, firstDay - oneDay), false);
  recordTasks(alice.id, firstDay);
  recordTasks(bob.id, firstDay, true);
  recordTasks(paused.id, firstDay);
  recordTasks(admin.id, firstDay);
  assert.equal(publishDailyQuestEvent(club, firstDay), true);
  assert.equal(publishDailyQuestEvent(club, firstDay + 1), false);
  const [event] = club.events!;
  assert.deepEqual([event.startDate, event.endDate, event.points], ["2026-12-01", "2026-12-09", 0.25]);
  assert.equal(club.eventAnnouncements!.length, 1);
  assert.equal(dailyQuestsView(club, alice.id, firstDay).event?.earnedPoints, 0.25);
  assert.equal(dailyQuestsView(club, alice.id, firstDay).event?.maxPoints, 1);
  assert.equal(dailyQuestsView(club, bob.id, firstDay).completedCount, 11);
  assert.equal(dailyQuestsView(club, bob.id, firstDay).event?.earnedPoints, 0);
  assert.equal(dailyQuestsView(club, paused.id, firstDay).event, undefined);
  assert.equal(dailyQuestsView(club, admin.id, firstDay).event, undefined);
  assert.equal(scoreFor(club, alice.id, "2026-12").activityPoints.event, 0.25);
  assert.ok(workspaceNotificationsFor(club, bob.id, firstDay).some(notice =>
    notice.kind === "activity" && notice.target.area === "event" && notice.target.eventId === event.id));
  assert.throws(() => applyAction(club, identity, "addEventParticipant", { eventId: event.id, memberId: bob.id }), /tự động/);
  assert.throws(() => applyAction(club, identity, "saveEventRounds", { eventId: event.id, memberId: bob.id, quantity: 4 }), /tự động/);
  applyGameChatMessage(club, bob.id, { text: "Mời cả Đội vào bàn nhé" }, firstDay + 1);
  assert.equal(dailyQuestsView(club, bob.id, firstDay + 1).event?.awardedToday, true);
  assert.equal(dailyQuestsView(club, bob.id, firstDay + 1).earnedCredits, 0);
  recordTasks(alice.id, firstDay + 2);
  for (let offset = 1; offset <= 9; offset++) {
    const at = firstDay + offset * oneDay;
    assert.equal(dailyQuestsView(club, alice.id, at).event?.awardedToday, offset === 9 ? undefined : false);
    recordTasks(alice.id, at);
  }
  assert.deepEqual(club.activityRegistrations!.filter(row => row.memberId === alice.id).map(row => row.date),
    Array.from({ length: 9 }, (_, offset) => vietnamDayKey(firstDay + offset * oneDay)));
  club.activityRegistrations!.reverse();
  const fifthDay = dailyQuestsView(club, alice.id, firstDay + 4 * oneDay);
  assert.equal(fifthDay.event?.earnedPoints, 1);
  assert.equal(fifthDay.event?.awardedToday, false);
  assert.equal(weeklyScoreFor(club, alice.id, "2026-11-30").activityPoints.event, 1);
  assert.equal(weeklyScoreFor(club, alice.id, "2026-12-07").activityPoints.event, 0);
  assert.equal(scoreFor(club, alice.id, "2026-12").activityPoints.event, 1);
  assert.equal(scoreFor(club, bob.id, "2026-12").activityPoints.event, 0.25);
  settleRoundEventNotices(club, firstDay);
  settleRoundEventNotices(club, firstDay + 9 * oneDay);
  assert.ok(workspaceNotificationsFor(club, alice.id, firstDay + 9 * oneDay).some(notice =>
    notice.kind === "activity" && notice.eventScore?.points === 1 && notice.eventScore.rounds === 9));
});

test("Daily Quests cover all 9 games + chat + milestones and sum to exactly 2,000 credits every day", () => {
  assert.equal(DAILY_QUEST_MAX_CREDITS, 2_000);
  assert.equal(DAILY_QUEST_MAX_CENTS, 200_000);
  assert.equal(DAILY_QUEST_GAMES.length, 9);

  const startMs = Date.parse("2026-11-01T10:00:00Z");
  for (let i = 0; i < 30; i++) {
    const day = vietnamDayKey(startMs + i * 86_400_000);
    const quests = dailyQuestsForDay(day);
    assert.equal(quests.length, 12, `Expected 12 quests on ${day}`);
    const total = quests.reduce((sum, q) => sum + q.rewardCredits, 0);
    assert.equal(total, DAILY_QUEST_MAX_CREDITS, `Expected exact 2,000 credits sum on ${day}`);

    for (const game of DAILY_QUEST_GAMES) {
      assert.ok(quests.some(q => q.metric === game && q.game === game), `Missing quest for ${game} on ${day}`);
    }
    assert.ok(quests.some(q => q.id === "chat-say" && q.metric === "chat"));
    assert.ok(quests.some(q => q.id === "explorer-5" && q.metric === "distinctGames" && q.target === 5));
    assert.ok(quests.some(q => q.id === "grand-master-9" && q.metric === "distinctGames" && q.target === 9));
  }

  assert.deepEqual(parseDailyQuestCommand({ kind: "claimAll" }), { kind: "claimAll" });
  assert.deepEqual(parseDailyQuestCommand({ kind: "claim", questId: "xo-move" }), { kind: "claim", questId: "xo-move" });
  assert.throws(() => parseDailyQuestCommand({ kind: "claim", questId: "" }), err => err instanceof DailyQuestError && err.status === 400);
  assert.throws(() => parseDailyQuestCommand(null), err => err instanceof DailyQuestError && err.status === 400);
});

test("Five game quests rotate daily from Vietnam midnight after the December challenge", () => {
  const start = Date.parse("2026-12-07T00:00:00+07:00");
  assert.equal(dailyQuestsForDay(vietnamDayKey(start - 1)).length, 12);
  const gamesSeen = new Set<string>();
  let previous: string[] = [];
  for (let i = 0; i < 9; i++) {
    const day = vietnamDayKey(start + i * 86_400_000);
    const quests = dailyQuestsForDay(day);
    assert.equal(quests.length, 5);
    if (day >= "2026-12-08") assert.ok(quests.every(quest => quest.rewardCredits === 400));
    assert.equal(new Set(quests.map(quest => quest.game)).size, 5);
    assert.ok(quests.every(quest => quest.category === "game"));
    const order = quests.map(quest => quest.id);
    assert.notDeepEqual(order, previous);
    previous = order;
    for (const quest of quests) gamesSeen.add(quest.game);
  }
  assert.deepEqual(gamesSeen, new Set([...DAILY_QUEST_GAMES, "noi-tu"]));
});

test("The catalog change replaces unfinished tasks in retired games and preserves completed tasks for the current day", () => {
  const day = "2026-12-09";
  const active = dailyQuestsForDay(day);
  assert.equal(active.length, 5);
  assert.ok(active.every(quest => !["nhip-pho", "coinflip", "wheel", "blackjack", "baccarat"].includes(quest.game)));

  const stored: StoredDailyQuestState = {
    day, counts: { "nhip-pho": 4 }, playedGames: ["nhip-pho"], claimedIds: [], claimedCents: 0,
  };
  const completed = dailyQuestsForDay(day, stored);
  assert.equal(completed.length, 5);
  assert.ok(completed.some(quest => quest.id === "nhip-pho-roll"));
  assert.equal(completed.reduce((sum, quest) => sum + quest.rewardCredits, 0), 2_000);
  assert.ok(!dailyQuestsForDay("2026-12-10", stored).some(quest => quest.game === "nhip-pho"));
});

test("Restoring the wheel leaves existing quest days intact and includes the wheel in future rotations", () => {
  for (let day = 9; day <= 22; day++) {
    assert.ok(dailyQuestsForDay(`2026-12-${day.toString().padStart(2, "0")}`).every(quest => quest.game !== "wheel"));
  }
  const future = Array.from({ length: 7 }, (_, i) => dailyQuestsForDay(`2026-12-${i + 23}`));
  assert.ok(future.some(quests => quests.some(quest => quest.game === "wheel")));
  assert.ok(future.every(quests => quests.length === 5));
});

test("Five daily quests can earn 2,000 credits and top up rewards already claimed today", () => {
  const { club, alice } = questFixture();
  const now = Date.parse("2026-12-08T10:00:00+07:00");
  const quests = dailyQuestsForDay(vietnamDayKey(now));
  for (const quest of quests) {
    if (quest.metric === "distinctGames") continue;
    for (let i = 0; i < quest.target; i++) trackDailyQuest(club, alice.id, quest.metric, now);
  }
  const bucket = club.games!.dailyQuests![alice.id];
  bucket.claimedIds = quests.map(quest => quest.id);
  bucket.claimedCents = 69_000;
  const before = dailyQuestsView(club, alice.id, now);
  assert.equal(before.maxCredits, 2_000);
  assert.equal(before.readyCount, 0);
  assert.equal(before.readyCredits, 1_310);
  const result = applyDailyQuestCommand(club, alice.id, { kind: "claimAll" }, now);
  assert.deepEqual(result.claimedIds, []);
  assert.equal(result.claimedCredits, 1_310);
  assert.equal(dailyQuestsView(club, alice.id, now).earnedCredits, 2_000);
  assert.throws(() => applyDailyQuestCommand(club, alice.id, { kind: "claimAll" }, now), /đã đạt giới hạn/);
});

test("The five-quest rollout counts previous same-day claims and pays only unclaimed tasks", () => {
  const { club, alice } = questFixture();
  const now = Date.parse("2026-12-07T15:00:00+07:00");
  for (const quest of dailyQuestsForDay(vietnamDayKey(now))) {
    if (quest.metric === "distinctGames") continue;
    for (let i = 0; i < quest.target; i++) trackDailyQuest(club, alice.id, quest.metric, now);
  }
  const before = dailyQuestsView(club, alice.id, now);
  const [first, ...others] = before.quests;
  assert.equal(before.completedCount, 5);
  assert.equal(before.readyCount, 5);
  const record = club.games!.dailyQuests![alice.id];
  record.claimedIds = [first.id, "chat-say"];
  record.claimedCents = (first.rewardCredits + 60) * 100;
  const expectedReward = others.reduce((sum, quest) => sum + quest.rewardCredits, 0);
  const after = dailyQuestsView(club, alice.id, now);
  assert.equal(after.readyCount, 4);
  assert.equal(after.remainingCredits, expectedReward);
  assert.equal(after.maxCredits, before.maxCredits + 60);
  assert.throws(() => applyDailyQuestCommand(club, alice.id, { kind: "claim", questId: first.id }, now),
    err => err instanceof DailyQuestError && err.status === 409);
  assert.throws(() => applyDailyQuestCommand(club, alice.id, { kind: "claim", questId: "chat-say" }, now),
    err => err instanceof DailyQuestError && err.status === 404);
  const receipt = applyDailyQuestCommand(club, alice.id, { kind: "claimAll" }, now);
  assert.deepEqual(receipt.claimedIds, others.map(quest => quest.id));
  assert.equal(receipt.claimedCredits, expectedReward);
  assert.equal(dailyQuestsView(club, alice.id, now).remainingCredits, 0);
});

test("All 9 games + Global Chat progress daily quests, enforce 2,000 credits cap, support 50% loan repay, and reset at Vietnam midnight", () => {
  const { club, alice, bob, paused } = questFixture();
  const baseNow = Date.parse("2026-11-30T10:00:00Z"); // 17:00 VN on 2026-11-30
  let t = baseNow;
  const tick = () => (t += 2_000);

  // 1. Coin Flip (play enough to guarantee completing target + test replay idempotency)
  for (let i = 1; i <= 4; i++) {
    const walletVer = club.games?.wallets[alice.id]?.version ?? 0;
    const cmd = { kind: "flip" as const, id: `flip-${i}`, stake: 1, walletVersion: walletVer, pick: "one" as const };
    applyCoinFlip(club, alice.id, cmd, "one", tick());
    if (i === 1) {
      // Replay same id should NOT increment progress twice
      applyCoinFlip(club, alice.id, cmd, "one", tick());
    }
  }
  assert.equal(dailyQuestsView(club, alice.id, t).quests.find(q => q.id === "coinflip-flip")?.completed, true);

  // 2. Wheel
  for (let i = 1; i <= 4; i++) {
    const walletVer = club.games?.wallets[alice.id]?.version ?? 0;
    const cmd = { kind: "spin" as const, id: `spin-${i}`, stake: 1, walletVersion: walletVer };
    applyGameCommand(club, alice.id, cmd, tick(), 1);
    if (i === 1) applyGameCommand(club, alice.id, cmd, tick(), 1);
  }

  // 3. XO
  const xoId = "xo-quest-room";
  applyGameCommand(club, alice.id, { kind: "create", id: xoId, stake: 1, walletVersion: club.games!.wallets[alice.id].version }, tick());
  applyGameCommand(club, bob.id, { kind: "join", id: xoId, stake: 1, walletVersion: club.games?.wallets[bob.id]?.version ?? 0 }, tick());
  for (let turnIdx = 0; turnIdx < 5; turnIdx++) {
    applyGameCommand(club, alice.id, { kind: "move", id: xoId, cell: turnIdx * 2, turn: turnIdx * 2 }, tick());
    if (turnIdx === 0) {
      // Replay same move does not double count
      applyGameCommand(club, alice.id, { kind: "move", id: xoId, cell: 0, turn: 0 }, tick());
    }
    applyGameCommand(club, bob.id, { kind: "move", id: xoId, cell: turnIdx * 2 + 100, turn: turnIdx * 2 + 1 }, tick());
  }

  // 4. Blackjack Solo (up to 3 hands)
  for (let i = 1; i <= 3; i++) {
    const deck = drawBlackjackDeck();
    applyBlackjackCommand(club, alice.id, {
      kind: "blackjackStart",
      id: `bj-${i}`,
      stake: 1,
      walletVersion: club.games!.wallets[alice.id].version,
    }, tick(), deck);
    const active = club.games?.wallets[alice.id]?.blackjack?.active;
    if (active) {
      applyBlackjackCommand(club, alice.id, {
        kind: "blackjackMove",
        id: `bj-${i}`,
        turn: active.moves.length,
        move: "stand",
        walletVersion: club.games!.wallets[alice.id].version,
      }, tick());
    }
  }

  // 5. Baccarat (3 deals)
  for (let i = 1; i <= 3; i++) {
    const cmd = {
      kind: "baccaratDeal" as const,
      id: `bac-${i}`,
      bets: { player: 1, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 },
      walletVersion: club.games!.wallets[alice.id].version,
    };
    applyBaccaratDeal(club, alice.id, cmd, tick());
    if (i === 1) applyBaccaratDeal(club, alice.id, cmd, tick());
  }

  // 6. Roulette 3D (mystery-box: Alice creates 1-trap room with 1 Bot, draws safe tiles on her turn)
  let mbGuard = 0;
  while ((dailyQuestsView(club, alice.id, t).quests.find(q => q.id === "roulette-shot")?.completed) !== true && mbGuard < 6) {
    mbGuard++;
    const nextMbId = `mb-q-${mbGuard}`;
    applyMysteryBoxCommand(club, alice.id, { kind: "create", requestId: nextMbId, traps: 1, stake: 1, bots: 1 }, tick());
    let rm = club.games!.mysteryRooms!.find(r => r.id === nextMbId)!;
    applyMysteryBoxCommand(club, alice.id, { kind: "ready", roomId: nextMbId, version: rm.version, ready: true, requestId: `rdy-${mbGuard}` }, tick());
    rm = club.games!.mysteryRooms!.find(r => r.id === nextMbId)!;
    applyMysteryBoxCommand(club, alice.id, { kind: "start", roomId: nextMbId, version: rm.version, requestId: `str-${mbGuard}` }, tick(), () => 0);
    rm = club.games!.mysteryRooms!.find(r => r.id === nextMbId)!;
    for (let pull = 0; pull < 3 && rm.status === "playing" && rm.turnMemberId === alice.id; pull++) {
      const trap = rm.trapTiles[0] ?? 0;
      const revealedTiles = new Set(rm.revealed.map(item => item.tile));
      let pick = 0;
      for (let cand = 0; cand < 12; cand++) {
        if (cand !== trap && !revealedTiles.has(cand)) { pick = cand; break; }
      }
      const unrevealed: number[] = [];
      for (let tile = 0; tile < 12; tile++) {
        if (!revealedTiles.has(tile)) unrevealed.push(tile);
      }
      const unrevealedIdx = Math.max(0, unrevealed.indexOf(pick));
      applyMysteryBoxCommand(club, alice.id, { kind: "draw", roomId: nextMbId, version: rm.version, requestId: `pul-${mbGuard}-${pull}` }, tick(), () => unrevealedIdx);
      rm = club.games!.mysteryRooms!.find(r => r.id === nextMbId)!;
    }
    if (rm.status === "playing") {
      applyMysteryBoxCommand(club, alice.id, { kind: "leave", roomId: nextMbId, version: rm.version, requestId: `lv-${mbGuard}` }, tick());
    }
  }

  // 7. Cờ Cá Ngựa (Solo mode — free 5 rolls across games)
  let ludoDone = false;
  let ludoGuard = 0;
  while (!ludoDone && ludoGuard < 20) {
    ludoGuard++;
    applyLudoCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "create", seats: 2, solo: true }, tick());
    for (let step = 0; step < 30; step++) {
      const rm = club.games!.ludoRooms!.at(-1)!;
      if (rm.status !== "playing") break;
      const cur = rm.players[rm.turn];
      if (cur.id === alice.id && rm.step === "roll") {
        applyLudoCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "roll", id: rm.id, version: rm.version }, tick(), () => 1);
      } else {
        break;
      }
      const after = club.games!.ludoRooms!.at(-1)!;
      if (after.status === "playing" && after.players[after.turn].id === alice.id && after.step === "move") {
        applyLudoCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "leave", id: after.id, version: after.version }, tick());
        break;
      }
      ludoDone = dailyQuestsView(club, alice.id, t).quests.find(q => q.id === "co-ca-ngua-roll")!.completed;
      if (ludoDone) break;
    }
    const lastLudo = club.games!.ludoRooms!.at(-1)!;
    if (lastLudo.status !== "finished") {
      applyLudoCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "leave", id: lastLudo.id, version: lastLudo.version }, tick());
    }
    ludoDone = dailyQuestsView(club, alice.id, t).quests.find(q => q.id === "co-ca-ngua-roll")!.completed;
  }

  // 8. Phố Mèo Tỷ Phú (Solo mode — 4 rolls)
  for (let i = 0; i < 4; i++) {
    applyCityCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "create", seats: 2, solo: true }, tick());
    const rm = club.cityGame!.rooms[0];
    applyCityCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "roll", id: rm.id, version: rm.version }, tick(), () => 1);
    const updated = club.cityGame!.rooms[0];
    applyCityCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "leave", id: updated.id, version: updated.version }, tick());
  }

  // 9. Tiến Lên Miền Nam (2-player room with Bob so Alice opens & plays >= 4 times across hands)
  for (let hand = 0; hand < 4; hand++) {
    applyTienLenCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "create", seats: 2, solo: false }, tick());
    let rm = club.games!.tienLenRooms!.find(r => r.status === "waiting")!;
    applyTienLenCreditsCommand(club, { id: bob.id, name: bob.name }, { kind: "join", id: rm.id }, tick());
    rm = club.games!.tienLenRooms!.find(r => r.id === rm.id)!;
    applyTienLenCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "start", id: rm.id, version: rm.version }, tick());
    rm = club.games!.tienLenRooms!.find(r => r.id === rm.id)!;
    // Play hints until Alice gets at least 1 valid play in this hand
    let alicePlayed = false;
    for (let step = 0; step < 8 && rm.status === "playing"; step++) {
      const turnPlayer = rm.players[rm.turn];
      const hint = findTienLenHint(turnPlayer.hand, rm.tableHand, rm.mustInclude);
      if (hint && !alicePlayed && turnPlayer.id === alice.id) {
        applyTienLenCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "play", id: rm.id, version: rm.version, cards: hint }, tick());
        alicePlayed = true;
        break;
      }
      if (hint) {
        applyTienLenCreditsCommand(club, { id: turnPlayer.id, name: turnPlayer.name }, { kind: "play", id: rm.id, version: rm.version, cards: hint }, tick());
      } else {
        applyTienLenCreditsCommand(club, { id: turnPlayer.id, name: turnPlayer.name }, { kind: "pass", id: rm.id, version: rm.version }, tick());
      }
      rm = club.games!.tienLenRooms!.find(r => r.id === rm.id)!;
    }
    rm = club.games!.tienLenRooms!.find(r => r.id === rm.id)!;
    if (rm.status !== "finished") {
      applyTienLenCreditsCommand(club, { id: bob.id, name: bob.name }, { kind: "leave", id: rm.id, version: rm.version }, tick());
      applyTienLenCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "leave", id: rm.id, version: rm.version }, tick());
    } else {
      applyTienLenCreditsCommand(club, { id: bob.id, name: bob.name }, { kind: "leave", id: rm.id, version: rm.version }, tick());
      applyTienLenCreditsCommand(club, { id: alice.id, name: alice.name }, { kind: "leave", id: rm.id, version: rm.version }, tick());
    }
  }

  // 10. Global Games Chat (3 messages spaced past duplicate guard)
  for (let i = 1; i <= 3; i++) {
    applyGameChatMessage(club, alice.id, { text: `Rủ cả nhà chơi vui số ${i}`, game: "games" }, tick());
  }

  const readyView = dailyQuestsView(club, alice.id, t);
  assert.equal(readyView.playedGames.length, 9);
  assert.equal(readyView.completedCount, 12);
  assert.equal(readyView.readyCount, 12);
  assert.equal(readyView.readyCredits, 2_000);

  // Inactive user cannot claim
  assert.throws(
    () => applyDailyQuestCommand(club, paused.id, { kind: "claimAll" }, t),
    err => err instanceof DailyQuestError && err.status === 403,
  );

  // Single claim + 50% automatic loan repayment verification
  const loanVer = club.games!.wallets[alice.id].version;
  applyCreditLoanCommand(club, alice.id, {
    operationId: "loan-dq-1",
    kind: "borrow",
    amountCents: 10_000,
    interestCents: 2_000,
    walletVersion: loanVer,
  }, tick());

  const beforeBalance = club.games!.wallets[alice.id].balanceCents;
  const singleReceipt = applyDailyQuestCommand(club, alice.id, { kind: "claim", questId: "coinflip-flip" }, tick());
  assert.equal(singleReceipt.claimedCredits, 120);
  assert.equal(singleReceipt.claimedCents, 12_000);
  assert.equal(singleReceipt.loanRepaymentCents, 6_000); // 50% of 12,000
  assert.equal(club.games!.wallets[alice.id].balanceCents, beforeBalance + 6_000);

  // Re-claiming same quest throws 409
  assert.throws(
    () => applyDailyQuestCommand(club, alice.id, { kind: "claim", questId: "coinflip-flip" }, tick()),
    err => err instanceof DailyQuestError && err.status === 409,
  );

  // Claim remaining 11 quests at once via claimAll -> hits exact 2,000 credits daily cap
  const batchReceipt = applyDailyQuestCommand(club, alice.id, { kind: "claimAll" }, tick());
  assert.equal(batchReceipt.claimedCredits, 1_880);
  assert.equal(batchReceipt.claimedCents, 188_000);
  assert.equal(singleReceipt.claimedCredits + batchReceipt.claimedCredits, DAILY_QUEST_MAX_CREDITS);

  const doneView = dailyQuestsView(club, alice.id, t);
  assert.equal(doneView.earnedCredits, 2_000);
  assert.equal(doneView.remainingCredits, 0);
  assert.equal(doneView.readyCount, 0);

  // Cannot claim again once capped
  assert.throws(
    () => applyDailyQuestCommand(club, alice.id, { kind: "claimAll" }, tick()),
    err => err instanceof DailyQuestError && err.status === 409,
  );

  // Vietnam midnight reset (UTC+7): 2026-11-30T17:00:00Z = 2026-12-01 00:00:00 VN
  const nextDayMs = nextVietnamMidnightMs(t);
  assert.equal(vietnamDayKey(nextDayMs - 1), "2026-11-30");
  assert.equal(vietnamDayKey(nextDayMs), "2026-12-01");
  const resetView = dailyQuestsView(club, alice.id, nextDayMs);
  assert.equal(resetView.day, "2026-12-01");
  assert.equal(resetView.earnedCredits, 0);
  assert.equal(resetView.remainingCredits, 2_000);
  assert.equal(resetView.playedGames.length, 0);
  assert.equal(resetView.completedCount, 0);

  // Member erasure removes stored dailyQuests bucket
  dropMemberFromGames(club, alice.id, true, nextDayMs);
  assert.equal(club.games?.dailyQuests?.[alice.id], undefined);
});
