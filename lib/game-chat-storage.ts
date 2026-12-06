import { GAME_CHAT_RETENTION_MS } from "./game-chat";

// Incrementing the revision makes concurrent workspace writes retry against the cleaned state.
export async function deleteExpiredChatMessages(db: D1Database, now = Date.now()) {
  const cutoff = now - GAME_CHAT_RETENTION_MS;
  const result = await db.prepare(`
    UPDATE club_state
    SET payload = json_set(payload, '$.games.chat', json((
      SELECT json_group_array(json(message.value))
      FROM json_each(payload, '$.games.chat') AS message
      WHERE json_extract(message.value, '$.at') > ?
    ))), revision = revision + 1
    WHERE id = 'main' AND EXISTS (
      SELECT 1 FROM json_each(payload, '$.games.chat') AS message
      WHERE json_extract(message.value, '$.at') <= ?
    )
  `).bind(cutoff, cutoff).run();
  return result.meta.changes > 0;
}
