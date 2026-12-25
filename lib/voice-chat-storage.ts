import { AuthError } from "./password";
import { voiceChatCapacity, type VoiceChatState, type VoiceSignal } from "./voice-chat";

const leaseMs = 90_000;
const signalLifetimeMs = 90_000;
const prepared = new WeakMap<D1Database, Promise<unknown>>();

export function ensureVoiceChat(db: D1Database) {
  let initialization = prepared.get(db);
  if (!initialization) {
    initialization = db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS game_voice_peers (
        member_id TEXT PRIMARY KEY, peer_id TEXT UNIQUE NOT NULL, muted INTEGER NOT NULL, expires_at INTEGER NOT NULL
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS game_voice_signals (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT, peer_from TEXT NOT NULL, peer_to TEXT NOT NULL,
        payload TEXT NOT NULL, expires_at INTEGER NOT NULL
      )`),
      db.prepare("CREATE INDEX IF NOT EXISTS game_voice_signal_target ON game_voice_signals(peer_to, sequence)"),
    ]).catch(error => {
      prepared.delete(db);
      throw error;
    });
    prepared.set(db, initialization);
  }
  return initialization;
}

export async function pruneVoiceChat(db: D1Database, now: number) {
  await ensureVoiceChat(db);
  await db.batch([
    db.prepare("DELETE FROM game_voice_peers WHERE expires_at<=?").bind(now),
    db.prepare("DELETE FROM game_voice_signals WHERE expires_at<=?").bind(now),
  ]);
}

export async function joinVoiceChat(db: D1Database, memberId: string, now: number) {
  const peerId = crypto.randomUUID();
  const response = await db.prepare(`INSERT INTO game_voice_peers(member_id,peer_id,muted,expires_at)
    SELECT ?,?,0,? WHERE (SELECT count(*) FROM game_voice_peers WHERE expires_at>? AND member_id<>?)<?
    ON CONFLICT(member_id) DO UPDATE SET peer_id=excluded.peer_id, muted=0, expires_at=excluded.expires_at`)
    .bind(memberId, peerId, now + leaseMs, now, memberId, voiceChatCapacity).run();
  if (!response.meta.changes) throw new AuthError(`Phòng thoại đã đủ ${voiceChatCapacity} người.`, 409);
  return peerId;
}

export async function readVoiceChat(db: D1Database, memberId: string, peerId: string, after: number,
  activeMembers: ReadonlySet<string>, now: number): Promise<VoiceChatState> {
  const [, peers, signals] = await db.batch([
    db.prepare(`UPDATE game_voice_peers SET expires_at=?
      WHERE member_id=? AND peer_id=? AND expires_at>? AND expires_at<=?`)
      .bind(now + leaseMs, memberId, peerId, now, now + leaseMs - 20_000),
    db.prepare("SELECT peer_id AS id, member_id AS memberId, muted FROM game_voice_peers WHERE expires_at>? ORDER BY member_id").bind(now),
    db.prepare(`SELECT s.sequence, s.peer_from AS sender, s.payload FROM game_voice_signals s
      JOIN game_voice_peers sender ON sender.peer_id=s.peer_from AND sender.expires_at>?
      JOIN game_voice_peers recipient ON recipient.peer_id=s.peer_to AND recipient.member_id=? AND recipient.expires_at>?
      WHERE s.peer_to=? AND s.sequence>? AND s.expires_at>? ORDER BY s.sequence LIMIT 100`)
      .bind(now, memberId, now, peerId, after, now),
  ]);
  const rows = (peers.results as { id: string; memberId: string; muted: number }[]).filter(row => activeMembers.has(row.memberId));
  if (!rows.some(row => row.id === peerId && row.memberId === memberId))
    throw new AuthError("Phiên thoại đã kết thúc. Hãy tham gia lại.", 410);
  const senders = new Set(rows.map(row => row.id));
  return {
    peers: rows.map(row => ({ ...row, muted: !!row.muted })),
    signals: (signals.results as { sequence: number; sender: string; payload: string }[])
      .filter(row => senders.has(row.sender))
      .map(row => ({ sequence: row.sequence, from: row.sender, signal: JSON.parse(row.payload) as VoiceSignal })),
  };
}

export async function leaveVoiceChat(db: D1Database, memberId: string, peerId: string) {
  await db.prepare("DELETE FROM game_voice_peers WHERE member_id=? AND peer_id=?").bind(memberId, peerId).run();
}

export async function muteVoiceChat(db: D1Database, memberId: string, peerId: string, muted: boolean, now: number) {
  const result = await db.prepare("UPDATE game_voice_peers SET muted=? WHERE member_id=? AND peer_id=? AND expires_at>?")
    .bind(Number(muted), memberId, peerId, now).run();
  if (!result.meta.changes) throw new AuthError("Phiên thoại đã kết thúc. Hãy tham gia lại.", 410);
}

export async function sendVoiceSignal(db: D1Database, memberId: string, from: string, to: string, signal: VoiceSignal, now: number) {
  if (from === to) throw new AuthError("Người nhận không hợp lệ.");
  const result = await db.prepare(`INSERT INTO game_voice_signals(peer_from,peer_to,payload,expires_at)
    SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM game_voice_peers WHERE member_id=? AND peer_id=? AND expires_at>?)
    AND EXISTS (SELECT 1 FROM game_voice_peers WHERE peer_id=? AND expires_at>?)
    AND (SELECT count(*) FROM game_voice_signals WHERE peer_from=? AND expires_at>?)<240`)
    .bind(from, to, JSON.stringify(signal), now + signalLifetimeMs, memberId, from, now, to, now, from, now).run();
  if (!result.meta.changes) throw new AuthError("Chưa gửi được tín hiệu thoại.", 409);
}
