export const PLINKO_ROWS = [8, 12, 16] as const;
export type PlinkoRows = (typeof PLINKO_ROWS)[number];

export const PLINKO_RISKS = ["low", "medium", "high"] as const;
export type PlinkoRisk = (typeof PLINKO_RISKS)[number];

export const PLINKO_MAX_BALLS = 20;
export const PLINKO_BALL_PRESETS = [1, 3, 5, 10, 20] as const;
export const PLINKO_RECENT_LIMIT = 15;
export const PLINKO_REFUND_EVERY = 10;
export const PLINKO_REFUND_PERCENT = 19;

export class PlinkoError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export const PLINKO_MULTIPLIERS: Record<PlinkoRows, Record<PlinkoRisk, readonly number[]>> = {
  8: {
    low: [5.6, 2.1, 1.1, 1.0, 0.5, 1.0, 1.1, 2.1, 5.6],
    medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
  },
  12: {
    low: [10, 3, 1.6, 1.4, 1.1, 1.0, 0.5, 1.0, 1.1, 1.4, 1.6, 3, 10],
    medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
  },
  16: {
    low: [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1.0, 0.5, 1.0, 1.1, 1.2, 1.4, 1.4, 2, 9, 16],
    medium: [110, 41, 10, 5, 3, 1.5, 1.0, 0.5, 0.3, 0.5, 1.0, 1.5, 3, 5, 10, 41, 110],
    high: [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000],
  },
};

export type PlinkoDropMode = "manual" | "auto";
export type PlinkoCommand = {
  id: string;
  stake: number;
  count: number;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  walletVersion: number;
  mode?: PlinkoDropMode;
};

export type PlinkoBallOutcome = {
  path: (0 | 1)[];
  bucket: number;
  multiplier: number;
  payoutCents: number;
};

export type PlinkoDropBatch = {
  id: string;
  at: number;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  stake: number;
  count: number;
  totalStakeCents: number;
  totalPayoutCents: number;
  netCents: number;
  maxMultiplier: number;
  balanceCents: number;
  walletVersion?: number;
  balls: PlinkoBallOutcome[];
  mode?: PlinkoDropMode;
  refundCents?: number;
  loanRepaymentCents?: number;
  walletChangeCents?: number;
};

export type PlinkoRecentItem = Omit<PlinkoDropBatch, "balls" | "walletVersion"> & {
  buckets: number[];
  multipliers: number[];
};

const uuidFormat = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function plinkoMultipliers(rows: PlinkoRows, risk: PlinkoRisk): readonly number[] {
  return PLINKO_MULTIPLIERS[rows][risk];
}

export function plinkoMaxMultiplier(rows: PlinkoRows, risk: PlinkoRisk): number {
  const list = PLINKO_MULTIPLIERS[rows][risk];
  return list[0];
}

export function plinkoBallPayoutCents(stake: number, multiplier: number): number {
  return Math.round(stake * multiplier * 100);
}

export function drawPlinkoBit(): 0 | 1 {
  const sample = new Uint8Array(1);
  crypto.getRandomValues(sample);
  return (sample[0] & 1) as 0 | 1;
}

export function drawPlinkoPath(rows: PlinkoRows, drawBit: () => 0 | 1 = drawPlinkoBit): (0 | 1)[] {
  if (drawBit === drawPlinkoBit) {
    const bytes = new Uint8Array(rows);
    crypto.getRandomValues(bytes);
    const path: (0 | 1)[] = new Array(rows);
    for (let i = 0; i < rows; i++) {
      path[i] = (bytes[i] & 1) as 0 | 1;
    }
    return path;
  }
  const path: (0 | 1)[] = new Array(rows);
  for (let i = 0; i < rows; i++) {
    path[i] = drawBit() ? 1 : 0;
  }
  return path;
}

export function resolvePlinkoBatch(
  stake: number,
  count: number,
  rows: PlinkoRows,
  risk: PlinkoRisk,
  drawBit: () => 0 | 1 = drawPlinkoBit,
): {
  balls: PlinkoBallOutcome[];
  totalStakeCents: number;
  totalPayoutCents: number;
  netCents: number;
  maxMultiplier: number;
} {
  const table = plinkoMultipliers(rows, risk);
  const balls: PlinkoBallOutcome[] = [];
  let totalPayoutCents = 0;
  let maxMultiplier = 0;

  for (let i = 0; i < count; i++) {
    const path = drawPlinkoPath(rows, drawBit);
    let bucket = 0;
    for (let step = 0; step < path.length; step++) {
      bucket += path[step];
    }
    const multiplier = table[bucket];
    const payoutCents = plinkoBallPayoutCents(stake, multiplier);
    totalPayoutCents += payoutCents;
    if (multiplier > maxMultiplier) maxMultiplier = multiplier;
    balls.push({ path, bucket, multiplier, payoutCents });
  }

  const totalStakeCents = stake * count * 100;
  const netCents = totalPayoutCents - totalStakeCents;
  return { balls, totalStakeCents, totalPayoutCents, netCents, maxMultiplier };
}

export function parsePlinkoCommand(body: unknown): PlinkoCommand {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PlinkoError("Thao tác Plinko không hợp lệ", 400);
  }
  const data = body as Record<string, unknown>;
  if (typeof data.id !== "string" || !uuidFormat.test(data.id)) {
    throw new PlinkoError("Mã lượt thả xu không hợp lệ", 400);
  }
  if (typeof data.stake !== "number" || !Number.isSafeInteger(data.stake) || data.stake < 1 || data.stake > 1_000_000_000) {
    throw new PlinkoError("Mức cược mỗi xu phải là số nguyên từ 1 trở lên", 400);
  }
  if (typeof data.count !== "number" || !Number.isInteger(data.count) || data.count < 1 || data.count > PLINKO_MAX_BALLS) {
    throw new PlinkoError(`Chỉ có thể thả từ 1 đến ${PLINKO_MAX_BALLS} xu mỗi lượt`, 400);
  }
  if (data.rows !== 8 && data.rows !== 12 && data.rows !== 16) {
    throw new PlinkoError("Chọn số tầng chốt 8, 12 hoặc 16", 400);
  }
  if (data.risk !== "low" && data.risk !== "medium" && data.risk !== "high") {
    throw new PlinkoError("Chọn mức độ rủi ro hợp lệ", 400);
  }
  if (typeof data.walletVersion !== "number" || !Number.isSafeInteger(data.walletVersion) || data.walletVersion < 0) {
    throw new PlinkoError("Phiên bản số dư không hợp lệ", 400);
  }
  if (data.mode !== undefined && data.mode !== "manual" && data.mode !== "auto") {
    throw new PlinkoError("Chế độ thả xu không hợp lệ", 400);
  }
  return {
    id: data.id,
    stake: data.stake,
    count: data.count,
    rows: data.rows,
    risk: data.risk,
    walletVersion: data.walletVersion,
    ...(data.mode === undefined ? {} : { mode: data.mode }),
  };
}
