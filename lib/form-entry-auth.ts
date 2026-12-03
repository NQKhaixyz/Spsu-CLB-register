import { guestFormMember } from "./form-attempts";
import { getNativeUserWithClub } from "./native-auth";
import { randomToken, tokenHash } from "./password";
import { readState } from "./store";

export async function formEntryIdentity(request: Request, formId: string, allowNewGuest = false) {
  const member = await getNativeUserWithClub(request);
  if (member?.member.role === "member") return { ...member, cookie: undefined };
  const secure = new URL(request.url).protocol === "https:";
  const key = secure ? "__Host-nhip_form" : "nhip_form_dev";
  let token = (request.headers.get("cookie") ?? "").split(";").map(part => part.trim()).find(part => part.startsWith(key + "="))?.slice(key.length + 1);
  let cookie: string | undefined;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!allowNewGuest) return;
    token = randomToken();
    cookie = `${key}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? "; Secure" : ""}`;
  }
  const state = member ?? await readState("", false);
  if (!state.club.forms?.some(form => form.id === formId && !form.draft && form.settings?.anyone)) return;
  const guest = guestFormMember("guest:" + (await tokenHash(formId + ":" + token)));
  return { ...state, userId: guest.id, member: guest, cookie };
}
