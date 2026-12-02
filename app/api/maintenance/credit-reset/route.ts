import { env } from "cloudflare:workers";
import { resetDecemberCredits } from "../../../../lib/december-credit-reset";
import { tokenHash } from "../../../../lib/password";
import { readState, writeState } from "../../../../lib/store";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const [expires, verifier] = (env.DECEMBER_CREDIT_RESET_AUTH ?? "").split(":");
  const token = request.headers.get("X-Nhip-Credit-Reset") ?? "";
  const now = Date.now();
  if (!/^\d{13}$/.test(expires) || now >= Number(expires) || !/^[a-f0-9]{64}$/.test(token) ||
    await tokenHash(token) !== verifier) {
    return json({ error: "Không có quyền thực hiện thao tác này" }, 403);
  }
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { club, revision } = await readState("", false);
      const alreadyReset = !!club.decemberCreditReset;
      const { at, wallets, awards } = resetDecemberCredits(club, now);
      if (alreadyReset || await writeState(club, revision)) {
        return json({ at, wallets, clearedAwards: awards.length,
          clearedPointCents: awards.reduce((points, award) => points + award.pointCents, 0), alreadyReset });
      }
    }
    return json({ error: "Dữ liệu vừa thay đổi. Vui lòng thử lại" }, 409);
  } catch (error) {
    console.error("maintenance:credit-reset", error instanceof Error ? error.name : "failure");
    return json({ error: "Chưa thể đặt lại credits" }, 503);
  }
}
