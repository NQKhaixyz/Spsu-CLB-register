import type { Club } from "./club";
import { memberNotificationsFor } from "./feedback-notifications";
import { isNoticeId } from "./notification-types";
import { androidFcmSettings, makeAndroidPushSender } from "./android-fcm";

const lookback = 86_400_000;
const lease = 60_000;
const maximumBatch = 40;
const prepared = new WeakSet<D1Database>();

export type AndroidInstallation = { installation: string; binding: string; version: number };
type AndroidToken = AndroidInstallation & { token: string };
type RegisteredDevice = AndroidToken & { memberId: string; userId: string; since: number };
type Delivery = { device: RegisteredDevice; notice: string; kind: string; expiresAt: number };

export function installationFrom(value: Record<string, unknown>): AndroidInstallation | undefined {
  const { installation, binding, version } = value;
  if (isNoticeId(installation) && isNoticeId(binding) && typeof version === "number" &&
    Number.isSafeInteger(version) && version > 0) return { installation, binding, version };
}

export function pushTokenFrom(value: Record<string, unknown>) {
  const installation = installationFrom(value);
  const { token } = value;
  if (installation && typeof token === "string" && /^[A-Za-z0-9:_.-]{20,4096}$/.test(token))
    return { ...installation, token };
}

export async function ensureAndroidPush(db: D1Database) {
  if (prepared.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS android_push_devices (
      installation_id TEXT PRIMARY KEY, binding_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
      session_hash TEXT NOT NULL REFERENCES auth_sessions(token_hash) ON DELETE CASCADE,
      member_id TEXT NOT NULL, version INTEGER NOT NULL,
      since INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 1
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS android_push_deliveries (
      binding_id TEXT NOT NULL, notice_id TEXT NOT NULL, next_attempt INTEGER NOT NULL,
      sent_at INTEGER, expires_at INTEGER NOT NULL, PRIMARY KEY (binding_id, notice_id)
    )`),
    db.prepare("CREATE INDEX IF NOT EXISTS android_push_deliveries_expiry ON android_push_deliveries(expires_at)"),
  ]);
  prepared.add(db);
}

export async function registerAndroidPush(db: D1Database, device: AndroidToken, sessionHash: string, memberId: string, userId: string, now = Date.now()) {
  await ensureAndroidPush(db);
  const result = await db.prepare(`INSERT INTO android_push_devices
    (installation_id, binding_id, token, session_hash, member_id, version, since)
    SELECT ?, ?, ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM auth_sessions s JOIN auth_accounts a ON a.id=s.account_id
      WHERE s.token_hash=? AND s.expires_at>? AND a.user_id=?)
    ON CONFLICT(installation_id) DO UPDATE SET
      binding_id=excluded.binding_id, token=excluded.token, session_hash=excluded.session_hash, member_id=excluded.member_id,
      version=excluded.version, enabled=1,
      since=CASE WHEN android_push_devices.binding_id=excluded.binding_id AND android_push_devices.member_id=excluded.member_id
        AND android_push_devices.enabled=1 THEN android_push_devices.since ELSE excluded.since END
    WHERE excluded.version>android_push_devices.version OR
      (excluded.version=android_push_devices.version AND android_push_devices.enabled=1
        AND excluded.binding_id=android_push_devices.binding_id AND excluded.member_id=android_push_devices.member_id)`)
    .bind(device.installation, device.binding, device.token, sessionHash, memberId, device.version, now, sessionHash, now, userId)
    .run();
  return result.meta.changes > 0;
}

// The two random installation identifiers can rotate or disable this device only.
export async function rotateAndroidPush(db: D1Database, device: AndroidToken, now = Date.now()) {
  await ensureAndroidPush(db);
  const result = await db.prepare(`UPDATE android_push_devices SET token=?, version=?
    WHERE installation_id=? AND binding_id=? AND enabled=1 AND version<=?
      AND EXISTS (SELECT 1 FROM auth_sessions s WHERE s.token_hash=session_hash AND s.expires_at>?)`)
    .bind(device.token, device.version, device.installation, device.binding, device.version, now).run();
  return result.meta.changes > 0;
}

export async function disableAndroidPush(db: D1Database, device: AndroidInstallation) {
  await ensureAndroidPush(db);
  await db.prepare(`UPDATE android_push_devices SET enabled=0,version=?
    WHERE installation_id=? AND binding_id=? AND version<=?`)
    .bind(device.version, device.installation, device.binding, device.version).run();
}

export function pendingAndroidDeliveries(club: Club, devices: readonly RegisteredDevice[], blocked: ReadonlySet<string>, now: number): Delivery[] {
  const members = new Map(club.members.map(member => [member.id, member]));
  const deliveries: Delivery[] = [];
  for (const device of devices) {
    const member = members.get(device.memberId);
    if (!member?.active || member.userId !== device.userId ||
      (club.testAccountsDisabled && device.userId === "native:test-member")) continue;
    for (const notice of memberNotificationsFor(club, member.id, true, now)) {
      if (notice.read || !isNoticeId(notice.id) || notice.createdAt <= device.since || notice.createdAt > now ||
        notice.createdAt + lookback <= now || blocked.has(`${device.binding}:${notice.id}`)) continue;
      deliveries.push({ device, notice: notice.id, expiresAt: notice.createdAt + lookback,
        kind: "feedbackId" in notice ? "feedback" : "sharingId" in notice ? "sharing" : notice.kind });
    }
  }
  return deliveries.sort((a, b) => a.expiresAt - b.expiresAt).slice(0, maximumBatch);
}

export async function deliverAndroidPush(env: Cloudflare.Env, now = Date.now()) {
  const db = env.DB;
  const config = androidFcmSettings(env);
  if (!db || !config) return;
  await ensureAndroidPush(db);
  const { results: devices } = await db.prepare(`SELECT d.installation_id AS installation, d.binding_id AS binding,
    d.token, d.version, d.member_id AS memberId, d.since, a.user_id AS userId
    FROM android_push_devices d JOIN auth_sessions s ON s.token_hash=d.session_hash
    JOIN auth_accounts a ON a.id=s.account_id WHERE d.enabled=1 AND s.expires_at>?`)
    .bind(now).all<RegisteredDevice>();
  if (!devices.length) return;
  const [row, deliveries] = await Promise.all([
    db.prepare("SELECT payload FROM club_state WHERE id='main'").first<{ payload: string }>(),
    db.prepare(`SELECT binding_id AS binding, notice_id AS notice FROM android_push_deliveries
      WHERE expires_at>? AND (sent_at IS NOT NULL OR next_attempt>?)`)
      .bind(now, now).all<{ binding: string; notice: string }>(),
  ]);
  if (!row) return;
  const blocked = new Set(deliveries.results.map(({ binding, notice }) => `${binding}:${notice}`));
  const pending = pendingAndroidDeliveries(JSON.parse(row.payload) as Club, devices, blocked, now);
  if (!pending.length) return;

  const send = await makeAndroidPushSender(config, now);
  const claims = await db.batch(pending.map(({ device, notice, expiresAt }) => db.prepare(`
    INSERT INTO android_push_deliveries (binding_id, notice_id, next_attempt, expires_at)
    SELECT ?, ?, ?, ? WHERE EXISTS (
      SELECT 1 FROM android_push_devices d JOIN auth_sessions s ON s.token_hash=d.session_hash
      WHERE d.installation_id=? AND d.binding_id=? AND d.token=? AND d.enabled=1 AND s.expires_at>?
    ) ON CONFLICT(binding_id,notice_id) DO UPDATE SET next_attempt=excluded.next_attempt
      WHERE android_push_deliveries.sent_at IS NULL AND android_push_deliveries.next_attempt<=?
  `).bind(device.binding, notice, now + lease, expiresAt, device.installation, device.binding, device.token, now, now)));
  const batch = pending.filter((_, index) => claims[index].meta.changes > 0);
  const updates: D1PreparedStatement[] = [];
  // Limit concurrent outbound requests in the Worker.
  for (let index = 0; index < batch.length; index += 6) {
    await Promise.all(batch.slice(index, index + 6).map(async ({ device, notice, kind }) => {
      const result = await send(device.token, { notice, binding: device.binding, kind });
      if (result === "sent") updates.push(db.prepare(`UPDATE android_push_deliveries SET sent_at=?
        WHERE binding_id=? AND notice_id=? AND sent_at IS NULL`).bind(Date.now(), device.binding, notice));
      if (result === "invalid") updates.push(db.prepare(`UPDATE android_push_devices SET enabled=0
        WHERE installation_id=? AND binding_id=? AND token=?`).bind(device.installation, device.binding, device.token));
    }));
  }
  updates.push(db.prepare("DELETE FROM android_push_deliveries WHERE expires_at<=?").bind(now));
  await db.batch(updates);
}
