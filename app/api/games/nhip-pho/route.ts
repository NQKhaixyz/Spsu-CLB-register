import type { Club } from "../../../../lib/club";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { applyCityCommand, CityError, cityNeedsTick, cityRoomFor, cityView, parseCityCommand, tickCityRoom } from "../../../../lib/nhip-pho";
import { AuthError } from "../../../../lib/password";
import { readBody, verifyOrigin } from "../../../../lib/photo-upload";
import { mutate } from "../../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const activeIds = (club: Club) => new Set(club.members.filter(member => member.active).map(member => member.id));

function failure(error: unknown) {
  if (error instanceof AuthError || error instanceof CityError) return json({ error: error.message }, error.status);
  console.error("nhip-pho", error);
  return json({ error: "Chưa cập nhật được Nhịp Phố. Vui lòng thử lại" }, 503);
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    const memberId = user.member.id, now = Date.now();
    const room = cityRoomFor(user.club.cityGame, memberId, now);
    if (!cityNeedsTick(room, activeIds(user.club), now))
      return json(cityView(user.club.cityGame, memberId, now));
    const { club } = await mutate(user.userId, current => {
      const active = activeIds(current);
      if (!active.has(memberId)) throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      const latest = cityRoomFor(current.cityGame, memberId, now);
      if (latest) tickCityRoom(latest, active, now);
    });
    return json(cityView(club.cityGame, memberId, now));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập để chơi" }, 401);
    verifyOrigin(request);
    const bytes = await readBody(request, "application/json", 2_000, "Thao tác không hợp lệ");
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new CityError("Thao tác không hợp lệ"); }
    const command = parseCityCommand(decoded), now = Date.now();
    const { club } = await mutate(user.userId, current => {
      const member = current.members.find(item => item.id === user.member.id && item.userId === user.userId && item.active);
      if (!member) throw new AuthError("Tài khoản đã ngừng hoạt động", 401);
      applyCityCommand(current.cityGame ??= { rooms: [] }, member, command, activeIds(current), now);
    });
    return json(cityView(club.cityGame, user.member.id, now));
  } catch (error) {
    return failure(error);
  }
}
