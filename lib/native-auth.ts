import { env } from "cloudflare:workers";
import { applyAction, type Identity } from "./actions";
import { ClubNotReadyError, mutate, readState } from "./store";
import { syncWeeks, today, uid, type Club } from "./club";
import { personKey } from "./availability";
import type { GamesState } from "./games";
import {
  AuthError,
  hashPassword,
  normalizeLogin,
  randomToken,
  tokenHash,
  validatePassword,
  verifyPassword,
} from "./password";

type Account = {
  id: string;
  login: string;
  user_id: string;
  display_name: string;
  email: string;
  password_hash: string;
};
const db = () => {
  if (!env.DB) throw new AuthError("Chưa kết nối được cơ sở dữ liệu.", 503);
  return env.DB;
};
const creditIssuer = {
  id: "account-credit-issuer",
  userId: "native:credit-issuer",
  login: "vuacobac",
  name: "Vua Cờ Bạc",
};
const reservedLogins = ["admin", "member", creditIssuer.login];
export const isCreditIssuerLogin = (value: unknown) =>
  typeof value === "string" && value.trim().toLowerCase() === creditIssuer.login;
const dummyPasswordHash =
  "100000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000";
type SessionScope = "workspace" | "credit-issuer";
type SessionAccount = Omit<Account, "password_hash">;
const accountColumns = "a.id,a.login,a.user_id,a.display_name,a.email";
const sessionJoin = "FROM auth_sessions s JOIN auth_accounts a ON a.id=s.account_id";
const cookieName = (request: Request, scope: SessionScope) => {
  const name = scope === "credit-issuer" ? "nhip_credit_issuer_session" : "nhip_session";
  return new URL(request.url).protocol === "https:" ? "__Host-" + name : name + "_dev";
};
export function sessionCookie(
  request: Request,
  value: string,
  maxAge = 604800,
  scope: SessionScope = "workspace",
) {
  return `${cookieName(request, scope)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
function cookieToken(request: Request, scope: SessionScope = "workspace") {
  return (
    (request.headers.get("cookie") ?? "")
      .split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName(request, scope) + "="))
      ?.split("=")[1] ?? ""
  );
}
async function sessionAccount(request: Request, scope: SessionScope) {
  const token = cookieToken(request, scope);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return db()
    .prepare(
      `SELECT ${accountColumns} ${sessionJoin} WHERE s.token_hash=? AND s.expires_at>?`,
    )
    .bind(await tokenHash(token), Date.now())
    .first<SessionAccount>();
}

type WorkspaceRoster = Pick<Club, "members" | "testAccountsDisabled"> & { games?: Pick<GamesState, "chat"> };
async function workspaceAccount(request: Request, scope: "club" | "roster" | "chat") {
  const token = cookieToken(request);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const rosterFields = "'members', json_extract(c.payload, '$.members'), 'testAccountsDisabled', json_extract(c.payload, '$.testAccountsDisabled')";
  const chatFields = ", 'games', json_object('chat', json_extract(c.payload, '$.games.chat'))";
  const payload = scope === "club" ? "c.payload"
    : `json_object(${rosterFields}${scope === "chat" ? chatFields : ""})`;
  const row = await db().prepare(`SELECT ${accountColumns}, ${payload} AS payload, c.revision
    ${sessionJoin} LEFT JOIN club_state c ON c.id='main'
    WHERE s.token_hash=? AND s.expires_at>? AND a.user_id<>?`)
    .bind(await tokenHash(token), Date.now(), creditIssuer.userId)
    .first<SessionAccount & { payload: string | null; revision: number | null }>();
  if (!row) return null;
  if (row.payload === null || row.revision === null) throw new ClubNotReadyError();
  return { ...row, payload: row.payload, revision: row.revision };
}

async function activeWorkspaceMember(account: SessionAccount, club: WorkspaceRoster) {
  const member = club.members.find((m) => m.userId === account.user_id);
  if (
    !member?.active ||
    (club.testAccountsDisabled && account.user_id === "native:test-member")
  ) {
    await db()
      .prepare("DELETE FROM auth_sessions WHERE account_id=?")
      .bind(account.id)
      .run();
    return null;
  }
  return member;
}

function workspaceIdentity(account: SessionAccount) {
  return {
    userId: account.user_id,
    displayName: account.display_name,
    email: account.email,
    accountId: account.id,
    login: account.login,
  };
}

export async function getNativeUserWithClub(request: Request, { refreshWorkspace = false } = {}) {
  const account = await workspaceAccount(request, "club");
  if (!account) return null;
  const state = await readState("", false, { refreshWorkspace, startingRow: account });
  const member = await activeWorkspaceMember(account, state.club);
  return member && { ...workspaceIdentity(account), ...state, member };
}

export async function getNativeUserWithRoster(request: Request, { includeChat = false } = {}) {
  const account = await workspaceAccount(request, includeChat ? "chat" : "roster");
  if (!account) return null;
  const club = JSON.parse(account.payload) as WorkspaceRoster;
  const member = await activeWorkspaceMember(account, club);
  return member && { ...workspaceIdentity(account), club, member, revision: account.revision };
}

export async function getNativeUser(request: Request): Promise<(Identity & { accountId: string; login: string }) | null> {
  const session = await getNativeUserWithRoster(request);
  if (!session) return null;
  const { userId, displayName, email, accountId, login } = session;
  return { userId, displayName, email, accountId, login };
}
const onlineWindowMs = 75_000;
const minimumSeenUpdateMs = 15_000;

export async function markWorkspaceSessionSeen(request: Request, now = Date.now()) {
  const token = cookieToken(request, "workspace");
  if (!/^[0-9a-f]{64}$/.test(token)) return;
  await db().prepare(`UPDATE auth_sessions SET last_seen_at=?
    WHERE token_hash=? AND expires_at>? AND (last_seen_at IS NULL OR last_seen_at<=?)`)
    .bind(now, await tokenHash(token), now, now - minimumSeenUpdateMs).run();
}

export async function onlineWorkspaceMembers(club: WorkspaceRoster, now = Date.now()) {
  const { results } = await db().prepare(`SELECT DISTINCT a.user_id AS userId
    FROM auth_sessions s JOIN auth_accounts a ON a.id=s.account_id
    WHERE s.last_seen_at>? AND s.expires_at>?`)
    .bind(now - onlineWindowMs, now).all<{ userId: string }>();
  const online = new Set(results.map(row => row.userId));
  return club.members
    .filter(member => member.active && member.userId && online.has(member.userId) &&
      !(club.testAccountsDisabled && member.userId === "native:test-member"))
    .map(({ id, name, avatarId }) => ({ id, name, avatarId }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

export async function getCreditIssuer(request: Request) {
  const account = await sessionAccount(request, "credit-issuer");
  return account?.user_id === creditIssuer.userId && account.id === creditIssuer.id && account.login === creditIssuer.login
    ? { id: account.id, name: account.display_name } : null;
}

export async function loginCreditIssuer(request: Request, data: Record<string, unknown>) {
  const category = "credit-issuer-login";
  await attempt(request, category, 12);
  const name = normalizeLogin(data.login);
  const password = validatePassword(data.password);
  const query = db().prepare("SELECT password_hash FROM auth_accounts WHERE id=? AND login=? AND user_id=?")
    .bind(creditIssuer.id, creditIssuer.login, creditIssuer.userId);
  const account = await query.first<Pick<Account, "password_hash">>();
  const initialHash = (env as typeof env & { NHIP_CREDIT_ISSUER_INITIAL_HASH?: string }).NHIP_CREDIT_ISSUER_INITIAL_HASH;
  const valid = await verifyPassword(password, account?.password_hash ?? initialHash ?? dummyPasswordHash);
  if (!valid || name !== creditIssuer.login || (!account && !initialHash)) {
    throw new AuthError("Tên đăng nhập hoặc mật khẩu chưa đúng.", 401);
  }
  if (!account) {
    await db().prepare("INSERT OR IGNORE INTO auth_accounts(id,login,user_id,display_name,email,password_hash) VALUES(?,?,?,?,'',?)")
      .bind(creditIssuer.id, creditIssuer.login, creditIssuer.userId, creditIssuer.name, initialHash).run();
    const created = await query.first<Pick<Account, "password_hash">>();
    if (created?.password_hash !== initialHash) throw new AuthError("Chưa khởi tạo được tài khoản cấp credits.", 409);
  }
  return issueSession(creditIssuer.id);
}

export async function logoutCreditIssuer(request: Request) {
  const token = cookieToken(request, "credit-issuer");
  if (/^[0-9a-f]{64}$/.test(token)) {
    await db().prepare("DELETE FROM auth_sessions WHERE token_hash=? AND account_id=?")
      .bind(await tokenHash(token), creditIssuer.id).run();
  }
}

export async function changeCreditIssuerPassword(request: Request, data: Record<string, unknown>) {
  const issuer = await getCreditIssuer(request);
  if (!issuer) throw new AuthError("Vui lòng đăng nhập tài khoản cấp credits.", 401);
  await attempt(request, "credit-issuer-password", 12);
  const current = validatePassword(data.currentPassword);
  const password = validatePassword(data.password);
  const account = await db().prepare("SELECT password_hash FROM auth_accounts WHERE id=? AND user_id=?")
    .bind(issuer.id, creditIssuer.userId).first<Pick<Account, "password_hash">>();
  if (!account || !await verifyPassword(current, account.password_hash))
    throw new AuthError("Mật khẩu hiện tại chưa đúng.", 401);
  const nextHash = await hashPassword(password);
  const result = await db().batch([
    db().prepare("UPDATE auth_accounts SET password_hash=? WHERE id=? AND user_id=? AND password_hash=?")
      .bind(nextHash, issuer.id, creditIssuer.userId, account.password_hash),
    db().prepare("DELETE FROM auth_sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM auth_accounts WHERE id=? AND password_hash=?)")
      .bind(issuer.id, issuer.id, nextHash),
  ]);
  if (!result[0].meta.changes) throw new AuthError("Mật khẩu vừa thay đổi. Vui lòng đăng nhập lại.", 409);
}

async function issueSession(accountId: string) {
  const token = randomToken();
  await db().batch([
    db()
      .prepare("DELETE FROM auth_sessions WHERE expires_at<=?")
      .bind(Date.now()),
    db()
      .prepare(
        "INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES (?,?,?)",
      )
      .bind(await tokenHash(token), accountId, Date.now() + 604800000),
  ]);
  return token;
}
async function attempt(
  request: Request,
  category: string,
  limit: number,
  seconds = 900,
  mode: "record" | "check" = "record",
) {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const key = await tokenHash(`${category}:${ip}`),
    now = Date.now(),
    reset = now + seconds * 1000;
  if (mode === "record")
    await db()
      .prepare(
        "INSERT INTO auth_attempts(key,count,reset_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset_at<=? THEN 1 ELSE count+1 END, reset_at=CASE WHEN reset_at<=? THEN ? ELSE reset_at END",
      )
      .bind(key, reset, now, now, reset)
      .run();
  const row = await db()
    .prepare("SELECT count,reset_at FROM auth_attempts WHERE key=?")
    .bind(key)
    .first<{ count: number; reset_at: number }>();
  const count = row && row.reset_at > now ? row.count : 0;
  if (mode === "check" ? count >= limit : count > limit)
    throw new AuthError(
      "Bạn thử quá nhiều lần. Vui lòng chờ ít phút rồi thử lại.",
      429,
    );
}
async function bootstrapAccounts() {
  const { club: current } = await readState("native-club-owner", true);
  const existing = await db()
    .prepare(
      "SELECT login FROM auth_accounts WHERE login IN ('admin','member')",
    )
    .all<{ login: string }>();
  const candidates: ("admin" | "member")[] = current.testAccountsDisabled
    ? ["admin"]
    : ["admin", "member"];
  const needed = candidates.filter(
    (login) => !existing.results.some((a) => a.login === login),
  );
  if (!needed.length) return;
  if (
    (needed.includes("admin") && !env.INITIAL_ADMIN_PASSWORD) ||
    (needed.includes("member") && !env.INITIAL_MEMBER_PASSWORD)
  )
    throw new AuthError(
      "Tài khoản ban đầu chưa được cấu hình. Liên hệ BĐH.",
      503,
    );
  const { club } = await mutate(
    "native-club-owner",
    (c) => {
      for (const role of needed) {
        if (role === "member" && c.testAccountsDisabled) continue;
        const userId = role === "admin" ? c.ownerId : "native:test-member";
        if (!c.members.some((m) => m.userId === userId)) {
          const prefix = role === "admin" ? "ADMIN" : "TEST";
          let n = 1;
          while (
            c.members.some(
              (m) =>
                m.studentId.toUpperCase() ===
                prefix + String(n).padStart(3, "0"),
            )
          )
            n++;
          c.members.push({
            id: uid(),
            userId,
            name: role === "admin" ? "Ban điều hành" : "Thành viên thử nghiệm",
            studentId: prefix + String(n).padStart(3, "0"),
            role,
            active: true,
            joined: today(),
            availability: [],
            extraDuties: false,
          });
        }
      }
      syncWeeks(c);
    },
    true,
  );
  for (const login of needed) {
    if (login === "member" && club.testAccountsDisabled) continue;
    const userId = login === "admin" ? club.ownerId : "native:test-member";
    const m = club.members.find((m) => m.userId === userId)!;
    const hash = await hashPassword(
      validatePassword(
        login === "admin"
          ? env.INITIAL_ADMIN_PASSWORD
          : env.INITIAL_MEMBER_PASSWORD,
      ),
    );
    await db()
      .prepare(
        "INSERT OR IGNORE INTO auth_accounts(id,login,user_id,display_name,email,password_hash) SELECT ?,?,?,?,?,? WHERE ?='admin' OR EXISTS(SELECT 1 FROM club_state WHERE id='main' AND COALESCE(json_extract(payload,'$.testAccountsDisabled'),0)=0)",
      )
      .bind(uid(), login, userId, m.name, m.email ?? "", hash, login)
      .run();
  }
}
export async function login(request: Request, data: Record<string, unknown>) {
  await attempt(request, "login", 30, 900, "check");
  await bootstrapAccounts();
  const name = normalizeLogin(data.login);
  const password = validatePassword(data.password);
  await attempt(request, `login:${name}`, 12, 900, "check");
  let account = await db()
    .prepare("SELECT * FROM auth_accounts WHERE login=?")
    .bind(name)
    .first<Account>();
  if (!account) {
    // An existing account can also sign in using the associated MSSV.
    const { club } = await readState("", false);
    const m = club.members.find((m) => m.studentId.toLowerCase() === name);
    if (m?.userId)
      account = await db()
        .prepare("SELECT * FROM auth_accounts WHERE user_id=?")
        .bind(m.userId)
        .first<Account>();
  }
  const valid = await verifyPassword(
    password,
    account?.password_hash ?? dummyPasswordHash,
  );
  if (!account || !valid || account.user_id === creditIssuer.userId) {
    await attempt(request, "login", 30);
    await attempt(request, `login:${name}`, 12);
    throw new AuthError("Tên đăng nhập hoặc mật khẩu chưa đúng.", 401);
  }
  const { club } = await readState("", false);
  const m = club.members.find((m) => m.userId === account.user_id);
  if (
    !m?.active ||
    (club.testAccountsDisabled && account.user_id === "native:test-member")
  )
    throw new AuthError("Tài khoản đã tạm dừng. Liên hệ BĐH để mở lại.", 403);
  return issueSession(account.id);
}
export async function register(
  request: Request,
  data: Record<string, unknown>,
) {
  await attempt(request, "register", 10, 3600);
  await bootstrapAccounts();
  const name = String(data.name ?? "")
      .trim()
      .slice(0, 100),
    studentId = normalizeLogin(data.studentId),
    password = validatePassword(data.password);
  if (name.length < 2 || reservedLogins.includes(studentId))
    throw new AuthError("Nhập họ tên và MSSV hợp lệ.");
  const accountId = uid(),
    userId = `native:${uid()}`,
    hash = await hashPassword(password);
  for (let tries = 0; tries < 5; tries++) {
    const { club, revision } = await readState("", false);
    if (club.members.some((m) => m.studentId.toLowerCase() === studentId))
      throw new AuthError(
        "MSSV đã có trong danh sách. Nhờ BĐH cấp mật khẩu hoặc dùng tài khoản đã có.",
        409,
      );
    if (
      club.members.some(
        (m) => m.needsStudentId && personKey(m.name) === personKey(name),
      )
    )
      throw new AuthError(
        "Tên đã có trong danh sách nhập từ file và đang chờ MSSV. Nhờ BĐH bổ sung MSSV và cấp mật khẩu để giữ đúng lịch trực, lịch sử của bạn.",
        409,
      );
    applyAction(club, { userId, displayName: name, email: "" }, "profile", {
      name,
      studentId,
    });
    try {
      const result = await db().batch([
        db()
          .prepare(
            "INSERT INTO auth_accounts(id,login,user_id,display_name,email,password_hash) SELECT ?,?,?,?,'',? WHERE EXISTS(SELECT 1 FROM club_state WHERE id='main' AND revision=?)",
          )
          .bind(accountId, studentId, userId, name, hash, revision),
        db()
          .prepare(
            "UPDATE club_state SET payload=?,revision=revision+1 WHERE id='main' AND revision=? AND EXISTS(SELECT 1 FROM auth_accounts WHERE id=?)",
          )
          .bind(JSON.stringify(club), revision, accountId),
      ]);
      if (result[1].meta.changes) return issueSession(accountId);
    } catch {
      throw new AuthError("MSSV hoặc tài khoản đã được sử dụng.", 409);
    }
  }
  throw new AuthError("Có người đang cập nhật. Vui lòng thử lại.", 409);
}
export async function logout(request: Request) {
  const token = cookieToken(request);
  if (token)
    await db()
      .prepare("DELETE FROM auth_sessions WHERE token_hash=?")
      .bind(await tokenHash(token))
      .run();
}
export async function setAccountPassword(
  request: Request,
  data: Record<string, unknown>,
) {
  const user = await getNativeUser(request);
  if (!user) throw new AuthError("Vui lòng đăng nhập.", 401);
  let hash: string | undefined;
  for (let tries = 0; tries < 5; tries++) {
    const { club, revision } = await readState("", false);
    const me = club.members.find((m) => m.userId === user.userId);
    if (!me?.active || me.role !== "admin")
      throw new AuthError("Chỉ BĐH được cấp mật khẩu.", 403);
    const target = club.members.find((m) => m.id === data.memberId);
    if (!target || target.userId === creditIssuer.userId) throw new AuthError("Không tìm thấy thành viên.", 404);
    if (club.testAccountsDisabled && target.userId === "native:test-member")
      throw new AuthError("Tài khoản thử nghiệm đã được ngừng sử dụng.", 403);
    const existing = target.userId
      ? await db()
          .prepare("SELECT * FROM auth_accounts WHERE user_id=?")
          .bind(target.userId)
          .first<Account>()
      : null;
    if (existing && data.createOnly)
      throw new AuthError("Thành viên đã có tài khoản. Không tạo lại mật khẩu ban đầu.", 409);
    const provisional = target.needsStudentId && !target.studentId;
    if (!existing && provisional && !data.login)
      throw new AuthError("Nhập tên đăng nhập để cấp tài khoản khi chưa có MSSV.");
    const loginName = existing?.login ?? normalizeLogin(provisional ? data.login : target.studentId);
    if (!existing) {
      const collision = await db()
        .prepare("SELECT id FROM auth_accounts WHERE login=?")
        .bind(loginName)
        .first<{ id: string }>();
      if (reservedLogins.includes(loginName) || collision)
        throw new AuthError(
          "MSSV trùng tên đăng nhập đã có hoặc tên dành riêng. Nhờ BĐH sửa MSSV trước khi cấp tài khoản.",
          409,
        );
    }
    hash ??= await hashPassword(validatePassword(data.password));
    if (existing) {
      const result = await db().batch([
        db()
          .prepare(
            "UPDATE auth_accounts SET password_hash=? WHERE id=? AND EXISTS(SELECT 1 FROM club_state WHERE id='main' AND revision=?)",
          )
          .bind(hash, existing.id, revision),
        db()
          .prepare(
            "DELETE FROM auth_sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM club_state WHERE id='main' AND revision=?)",
          )
          .bind(existing.id, revision),
      ]);
      if (result[0].meta.changes) return { login: loginName };
      continue;
    }
    const userId = target.userId ?? `native:${uid()}`;
    const accountId = uid();
    target.userId = userId;
    target.loginName = loginName;
    syncWeeks(club);
    club.logs.unshift({
      at: new Date().toISOString(),
      actor: me.name,
      text: `Cấp tài khoản cho ${target.name}`,
    });
    club.logs = club.logs.slice(0, 2000);
    try {
      const result = await db().batch([
        db()
          .prepare(
            "INSERT INTO auth_accounts(id,login,user_id,display_name,email,password_hash) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM club_state WHERE id='main' AND revision=?)",
          )
          .bind(
            accountId,
            loginName,
            userId,
            target.name,
            target.email ?? "",
            hash,
            revision,
          ),
        db()
          .prepare(
            "UPDATE club_state SET payload=?,revision=revision+1 WHERE id='main' AND revision=? AND EXISTS(SELECT 1 FROM auth_accounts WHERE id=?)",
          )
          .bind(JSON.stringify(club), revision, accountId),
      ]);
      if (result[1].meta.changes) return { login: loginName };
    } catch {
      throw new AuthError(
        "Tên đăng nhập đã tồn tại. Liên hệ chủ quản trị.",
        409,
      );
    }
  }
  throw new AuthError("Có người đang cập nhật. Vui lòng thử lại.", 409);
}

export async function updateOwnProfile(request: Request, data: Record<string, unknown>) {
  const user = await getNativeUser(request);
  if (!user) throw new AuthError("Vui lòng đăng nhập.", 401);
  const studentId = normalizeLogin(data.studentId);
  for (let tries = 0; tries < 5; tries++) {
    const { club, revision } = await readState("", false);
    const me = club.members.find((m) => m.userId === user.userId);
    if (!me?.active) throw new AuthError("Tài khoản đã ngừng hoạt động.", 403);
    const collision = await db().prepare("SELECT id FROM auth_accounts WHERE login=? AND id<>?").bind(studentId, user.accountId).first<{id:string}>();
    if (collision) throw new AuthError("MSSV trùng tên đăng nhập của người khác. Vui lòng kiểm tra lại.", 409);
    applyAction(club, user, "profile", data);
    const payload = JSON.stringify(club);
    const result = await db().batch([
      db().prepare("UPDATE club_state SET payload=?,revision=revision+1 WHERE id='main' AND revision=?").bind(payload, revision),
      db().prepare("UPDATE auth_accounts SET display_name=?,email=? WHERE id=? AND EXISTS(SELECT 1 FROM club_state WHERE id='main' AND revision=? AND payload=?)").bind(me.name, me.email ?? "", user.accountId, revision+1, payload),
    ]);
    if (result[0].meta.changes) return { club, revision: revision+1 };
  }
  throw new AuthError("Có người đang cập nhật. Vui lòng thử lại.", 409);
}

export async function revokeAccountsByUserIds(userIds: string[]) {
  for (const userId of new Set(userIds)) {
    await db().batch([
      db()
        .prepare(
          "DELETE FROM auth_sessions WHERE account_id IN (SELECT id FROM auth_accounts WHERE user_id=?)",
        )
        .bind(userId),
      db().prepare("DELETE FROM auth_accounts WHERE user_id=?").bind(userId),
    ]);
  }
}
export async function changeOwnPassword(
  request: Request,
  data: Record<string, unknown>,
) {
  const user = await getNativeUser(request);
  if (!user) throw new AuthError("Vui lòng đăng nhập.", 401);
  await attempt(request, "password-change", 12);
  const account = await db()
    .prepare("SELECT * FROM auth_accounts WHERE id=?")
    .bind(user.accountId)
    .first<Account>();
  if (
    !account ||
    !(await verifyPassword(
      String(data.currentPassword ?? ""),
      account.password_hash,
    ))
  )
    throw new AuthError("Mật khẩu hiện tại chưa đúng.", 401);
  const hash = await hashPassword(validatePassword(data.password));
  await db().batch([
    db()
      .prepare("UPDATE auth_accounts SET password_hash=? WHERE id=?")
      .bind(hash, account.id),
    db()
      .prepare("DELETE FROM auth_sessions WHERE account_id=?")
      .bind(account.id),
  ]);
  return issueSession(account.id);
}
