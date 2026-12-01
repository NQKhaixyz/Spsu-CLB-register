import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { pendingCreditEntries } from "../lib/credit-history";
import { applyCreditLoanCommand, applyPlinkoDrop, maxPlinkoStake, plinkoView } from "../lib/games";
import {
  PLINKO_MAX_BALLS,
  PLINKO_RISKS,
  PLINKO_ROWS,
  plinkoMultipliers,
  PlinkoError,
  parsePlinkoCommand,
  resolvePlinkoBatch,
  type PlinkoCommand,
  type PlinkoDropMode,
} from "../lib/plinko";

function binomialCoeff(n: number, k: number): number {
  let num = 1;
  for (let i = 1; i <= k; i++) {
    num = (num * (n - i + 1)) / i;
  }
  return num;
}

function plinkoFixture() {
  const club = createClub("test-plinko");
  const alice: Member = {
    id: "alice",
    name: "Bé Cánh Cụt",
    studentId: "PLK-001",
    userId: "user-alice",
    role: "member",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  const paused: Member = {
    id: "paused",
    name: "Tài khoản nghỉ",
    studentId: "PLK-002",
    userId: "user-paused",
    role: "member",
    active: false,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  club.members = [alice, paused];
  return { club, alice, paused };
}

test("Plinko payout tables are symmetric with ~99% binomial RTP and parsePlinkoCommand enforces strict bounds", () => {
  for (const rows of PLINKO_ROWS) {
    const totalPaths = 2 ** rows;
    for (const risk of PLINKO_RISKS) {
      const table = plinkoMultipliers(rows, risk);
      assert.equal(table.length, rows + 1);

      let expectedReturn = 0;
      for (let k = 0; k <= rows; k++) {
        assert.equal(table[k], table[rows - k], `Asymmetric ${rows} ${risk} at ${k}`);
        expectedReturn += (binomialCoeff(rows, k) / totalPaths) * table[k];
      }
      assert.ok(expectedReturn >= 0.985 && expectedReturn <= 0.995, `RTP ${rows}:${risk} = ${expectedReturn}`);
    }
  }

  const validId = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(
    parsePlinkoCommand({ id: validId, stake: 25, count: 10, rows: 12, risk: "medium", walletVersion: 0 }),
    { id: validId, stake: 25, count: 10, rows: 12, risk: "medium", walletVersion: 0 },
  );
  assert.throws(() => parsePlinkoCommand({ id: "bad", stake: 10, count: 1, rows: 8, risk: "low", walletVersion: 0 }), PlinkoError);
  assert.throws(() => parsePlinkoCommand({ id: validId, stake: 0, count: 1, rows: 8, risk: "low", walletVersion: 0 }), PlinkoError);
  assert.throws(() => parsePlinkoCommand({ id: validId, stake: 10, count: PLINKO_MAX_BALLS + 1, rows: 8, risk: "low", walletVersion: 0 }), PlinkoError);
  assert.throws(() => parsePlinkoCommand({ id: validId, stake: 10, count: 1, rows: 10, risk: "low", walletVersion: 0 }), PlinkoError);
  assert.equal(parsePlinkoCommand({ id: validId, stake: 1, count: 1, rows: 8, risk: "low", walletVersion: 0, mode: "auto" }).mode, "auto");
  assert.throws(() => parsePlinkoCommand({ id: validId, stake: 1, count: 1, rows: 8, risk: "low", walletVersion: 0, mode: "other" }), PlinkoError);
});

test("Plinko multi-coin batch drops settle Credits atomically, support replay idempotency, auto-repay loans, and enforce wallet guards", () => {
  const { club, alice, paused } = plinkoFixture();
  let t = 1_870_000_000_000;
  const tick = () => (t += 1_000);

  // Deterministic always-right path hits rightmost high pocket (16x on 8-row low -> 10 credits -> 56 credits/coin)
  const resolved = resolvePlinkoBatch(10, 5, 8, "low", () => 1);
  assert.equal(resolved.balls.length, 5);
  assert.equal(resolved.totalStakeCents, 5_000);
  assert.equal(resolved.totalPayoutCents, 5 * 5_600);
  assert.equal(resolved.netCents, 23_000);
  assert.equal(resolved.maxMultiplier, 5.6);

  // Drop 5 coins atomically on server
  const initView = plinkoView(club, alice.id, 1);
  assert.equal(initView.balanceCents, 1_000_000); // 10,000 cr
  const dropId1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const drop1 = applyPlinkoDrop(
    club,
    alice.id,
    { id: dropId1, stake: 10, count: 5, rows: 8, risk: "low", walletVersion: initView.walletVersion },
    tick(),
    () => 1,
  );
  assert.equal(drop1.count, 5);
  assert.equal(drop1.balls.length, 5);
  assert.equal(drop1.netCents, 23_000);
  assert.equal(drop1.balanceCents, 1_023_000);

  // Replay with identical config returns cached drop without charging or mutating balance
  const replay = applyPlinkoDrop(
    club,
    alice.id,
    { id: dropId1, stake: 10, count: 5, rows: 8, risk: "low", walletVersion: 0 },
    tick(),
    () => 0,
  );
  assert.equal(replay.netCents, 23_000);
  assert.equal(club.games!.wallets[alice.id].balanceCents, 1_023_000);

  // Replay with altered parameters fails with 409
  assert.throws(
    () => applyPlinkoDrop(club, alice.id, { id: dropId1, stake: 20, count: 5, rows: 8, risk: "low", walletVersion: 0 }, tick()),
    err => err instanceof Error && "status" in err && err.status === 409,
  );

  // Stale walletVersion fails with 409
  assert.throws(
    () => applyPlinkoDrop(club, alice.id, { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", stake: 10, count: 1, rows: 8, risk: "low", walletVersion: 0 }, tick()),
    err => err instanceof Error && "status" in err && err.status === 409,
  );

  // 0 netCents drop (stake 10 * 2 coins landing on 1.0x center-adjacent pockets on 8-row low: sum=3 bits -> 1.0x) STILL advances walletVersion
  let bitIdx = 0;
  const bits = [1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0] as const;
  const vBeforeZero = club.games!.wallets[alice.id].version;
  const zeroDrop = applyPlinkoDrop(
    club,
    alice.id,
    { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", stake: 10, count: 2, rows: 8, risk: "low", walletVersion: vBeforeZero },
    tick(),
    () => bits[bitIdx++ % bits.length],
  );
  assert.equal(zeroDrop.netCents, 0);
  assert.equal(club.games!.wallets[alice.id].version, vBeforeZero + 1);

  // Active loan automatically repays 50% of positive Plinko net profit
  applyCreditLoanCommand(club, alice.id, {
    operationId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    kind: "borrow",
    amountCents: 20_000,
    interestCents: 4_000,
    walletVersion: club.games!.wallets[alice.id].version,
  }, tick());
  const loanDrop = applyPlinkoDrop(
    club,
    alice.id,
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", stake: 10, count: 2, rows: 8, risk: "low", walletVersion: club.games!.wallets[alice.id].version },
    tick(),
    () => 1,
  );
  // 2 coins * 10 cr -> 2 * 56 cr = 112 cr => net +92 cr (9,200 cents) => 50% loan repay = 4,600 cents
  assert.equal(loanDrop.netCents, 9_200);
  assert.equal(loanDrop.loanRepaymentCents, 4_600);

  // Insufficient balance guard
  const overMax = maxPlinkoStake(club, alice.id, 8, "low", 20) + 100;
  assert.throws(
    () => applyPlinkoDrop(club, alice.id, { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", stake: overMax, count: 20, rows: 8, risk: "low", walletVersion: club.games!.wallets[alice.id].version }, tick()),
    err => err instanceof Error && "status" in err && err.status === 409,
  );

  // Inactive account guard
  assert.throws(
    () => applyPlinkoDrop(club, paused.id, { id: "99999999-9999-4999-8999-999999999999", stake: 1, count: 1, rows: 8, risk: "low", walletVersion: 0 }, tick()),
    err => err instanceof Error && "status" in err && err.status === 403,
  );
});

test("Plinko refunds 19% of each ten manual batches once and skips automatic and legacy drops", () => {
  const { club, alice } = plinkoFixture();
  const view = () => plinkoView(club, alice.id, 1);
  const drop = (bucket: number, count = 1, mode: PlinkoDropMode | undefined = "manual") => {
    const command: PlinkoCommand = {
      id: crypto.randomUUID(), stake: 1, count, rows: 8, risk: "low", walletVersion: view().walletVersion, mode,
    };
    let step = 0;
    return { command, result: applyPlinkoDrop(club, alice.id, command, 1000, () => step++ % 8 < bucket ? 1 : 0) };
  };

  assert.equal(drop(4, 20).result.netCents, -1_000);
  assert.deepEqual(view().refundProgress, { manualDrops: 1, pendingRefundCents: 190 });
  assert.equal(drop(0).result.netCents, 460);
  for (let i = 0; i < 7; i++) drop(3);
  const progress = { manualDrops: 9, pendingRefundCents: 103 };
  assert.deepEqual(view().refundProgress, progress);

  assert.equal(drop(0, 1, "auto").result.netCents, 460);
  assert.equal(drop(4, 2, "auto").result.netCents, -100);
  const { command: autoCommand } = drop(3, 1, "auto");
  assert.throws(() => applyPlinkoDrop(club, alice.id, { ...autoCommand, mode: "manual" }, 1001), /cấu hình khác/);
  const { mode: _mode, ...legacyCommand } = autoCommand;
  const legacy = applyPlinkoDrop(club, alice.id, { ...legacyCommand, id: crypto.randomUUID(), walletVersion: view().walletVersion }, 1001, () => 1);
  assert.equal(legacy.netCents, 460);
  assert.deepEqual(view().refundProgress, progress);

  const before = view().balanceCents;
  const tenth = drop(4);
  assert.equal(tenth.result.refundCents, 112);
  assert.equal(tenth.result.walletChangeCents, 62);
  assert.equal(view().balanceCents, before + 62);
  assert.deepEqual(view().refundProgress, { manualDrops: 0, pendingRefundCents: 0 });
  const replay = applyPlinkoDrop(club, alice.id, tenth.command, 1002);
  assert.equal(replay.refundCents, 112);
  assert.deepEqual(pendingCreditEntries(club.games)?.filter(row => row.kind === "refund").map(row => row.changeCents), [112]);
  assert.equal(view().balanceCents, before + 62);

  drop(0);
  for (let i = 0; i < 8; i++) drop(3);
  assert.equal(drop(3).result.refundCents, undefined);
  assert.deepEqual(view().refundProgress, { manualDrops: 0, pendingRefundCents: 0 });
  drop(4);
  assert.deepEqual(view().refundProgress, { manualDrops: 1, pendingRefundCents: 10 });
});
