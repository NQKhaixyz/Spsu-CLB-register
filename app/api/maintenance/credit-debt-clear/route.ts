import { env } from "cloudflare:workers";
import type { GamesState } from "../../../../lib/games";
import { recordCreditDebt } from "../../../../lib/credit-history";
import { tokenHash } from "../../../../lib/password";
import { readState, writeState } from "../../../../lib/store";

export const dynamic = "force-dynamic";
const operation = "2026-12-08-followup";
const zero = BigInt(0);
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function allowed(request: Request, now: number) {
  const [expires, verifier] = (env.NHIP_DEBT_CLEAR_AUTH ?? "").split(":");
  const token = request.headers.get("X-Nhip-Debt-Clear") ?? "";
  return /^\d{13}$/.test(expires) && now < Number(expires) && /^[a-f0-9]{64}$/.test(token) &&
    await tokenHash(token) === verifier;
}

function outstanding(games?: GamesState) {
  return Object.entries(games?.wallets ?? {}).flatMap(([memberId, wallet]) => {
    const debt = BigInt(wallet.loanDebtCents ?? "0");
    return debt > zero ? [{ memberId, wallet, debt }] : [];
  });
}

export async function GET(request: Request) {
  if (!await allowed(request, Date.now())) return json({ error: "Không có quyền xem dư nợ toàn Đội" }, 403);
  const { club, revision } = await readState("", false);
  const debts = outstanding(club.games);
  const receipt = club.games?.debtClearReceipt;
  return json({ revision, borrowers: debts.length, debtCents: debts.reduce((sum, row) => sum + row.debt, zero).toString(),
    receipt: receipt?.operation === operation ? receipt : undefined });
}

export async function POST(request: Request) {
  const now = Date.now();
  if (!await allowed(request, now)) return json({ error: "Không có quyền xóa dư nợ toàn Đội" }, 403);
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { club, revision } = await readState("", false);
      const games = club.games ??= { wallets: {}, rooms: [] };
      if (games.debtClearReceipt?.operation === operation) return json({ receipt: games.debtClearReceipt, alreadyCleared: true });
      const debts = outstanding(games);
      for (const { memberId, wallet } of debts) {
        delete wallet.loanDebtCents;
        recordCreditDebt(games, memberId, { at: now, kind: "cleared", debtCents: "0", repaidCents: 0 });
      }
      const receipt = { operation, at: now, borrowers: debts.length, clearedCents: debts.reduce((sum, row) => sum + row.debt, zero).toString() };
      games.debtClearReceipt = receipt;
      if (await writeState(club, revision)) return json({ receipt, alreadyCleared: false });
    }
    return json({ error: "Dữ liệu vừa thay đổi, vui lòng thử lại" }, 409);
  } catch (error) {
    console.error("maintenance:credit-debt-clear", error instanceof Error ? error.name : "failure");
    return json({ error: "Chưa thể xóa dư nợ" }, 503);
  }
}
