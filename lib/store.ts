import { env } from "cloudflare:workers";
import { withClubAccountAccess } from "./access";
import { applyStandardMeetingSetup, createClub, removeInactiveDutyAssignments, settleScheduledMeetings, syncWeeks, weekId, today, type Club } from "./club";
import { pruneBulletinState } from "./bulletin";
import { settleBulletinMonthScores } from "./bulletin-score";
import { bulletinMediaIds, removedBulletinKeys } from "./bulletin-media";
import { queuePhotoDeletions } from "./photo-deletion";
import { clearLegacyInactivity, closeOffGameRooms, closeRetiredCardTables, initializeCreditHistory, settleExpiredCityRooms, settleExpiredLudoRooms, settleExpiredMysteryTurns, settleExpiredTienLenRooms, settleExpiredWaitingBets } from "./games";
import { settleRoundEventNotices } from "./round-event-notifications";
import { settlePublishedDutyNotices } from "./activity-notifications";
import { removeWithdrawnEventRegistrations, restorePeerSupportCriterion, settleEndedEventRegistrations } from "./activity";
import { applyHistoricalDutyMorningStartCorrection, initializeDutyTimeInheritance } from "./duty-times";
import { retainLegacyDutyPhotoTimes, settleMissedDutySubmissions } from "./duty-submissions";
import { approvePendingDutyPhoto, type DutyPhotoApproval } from "./duty-photo-storage";
import { clearPendingCreditEntries, creditHistoryWrites } from "./credit-history";
import { initializeCreditDebtHistory } from "./credit-debt-history";
import { ensureCreditItemReceipts, writeCreditItemReceipt, type NewCreditItemReceipt } from "./credit-item-receipts";
import { retireSharingRoles } from "./sharing";
import { publishDailyQuestEvent } from "./daily-quest-event";
import { gameplayEnabled } from "./games-availability";
import { classifyFirstAttendanceSlip, syncMeetingFormRecipients, type FormAnswerWrite } from "./club-forms";
import { settleExpiredFormAttempts } from "./form-attempts";
import { pruneExpiredGameChat } from "./game-chat";
import { applyCurrentCbhtRule, applyDecemberAssignmentRates, removeDeletedAssignmentScores } from "./club-assignments";
import { initializeGameTitleHistory } from "./game-title-history";
import { settlePartyRooms } from "./party-games";
import { closeExpiredChessWaitingRooms } from "./co-vua-rooms";
import { settleDutySchedule } from "./duty-scheduling";
import { settleDutySwapRequests } from "./duty-registration";
import { clearRequestedDutyDraft, dutyDraftClearanceId, type DutyDraftClearance } from "./duty-draft-clearance";

function settleTimedGameRooms(club: Club, now: number) {
  return gameplayEnabled && [
    settleExpiredWaitingBets(club, now),
    settleExpiredMysteryTurns(club, now),
    settlePartyRooms(club, now),
    settleExpiredCityRooms(club, now),
    settleExpiredLudoRooms(club, now),
    settleExpiredTienLenRooms(club, now),
    closeExpiredChessWaitingRooms(club, now),
  ].some(Boolean);
}

async function updateTimedRules(db: D1Database, club: Club, revision: number) {
  const now = Date.now();
  const updatedMeetingSetup = applyStandardMeetingSetup(club, now);
  const restoredPeerSupport = restorePeerSupportCriterion(club, new Date(now));
  const closedMeetings = settleScheduledMeetings(club, now);
  const classifiedAttendanceSlip = classifyFirstAttendanceSlip(club);
  const updatedFormRecipients = syncMeetingFormRecipients(club, now);
  const closedBulletinMonth = settleBulletinMonthScores(club, now);
  const changedHistoricalHours = applyHistoricalDutyMorningStartCorrection(club).changed;
  const inheritedHours = initializeDutyTimeInheritance(club, weekId(today(new Date(now))));
  const migratePhotoTimestamps = !club.dutyPhotoTimestampsMigrated;
  if (migratePhotoTimestamps) {
    const photos = await db.prepare("SELECT shift_id AS shiftId, member_id AS memberId, submitted_at AS submittedAt FROM duty_evidence")
      .all<{ shiftId: string; memberId: string; submittedAt: number }>();
    retainLegacyDutyPhotoTimes(club, photos.results);
  }
  const absentDuties = settleMissedDutySubmissions(club, now);
  const removedInactiveDuties = removeInactiveDutyAssignments(club, new Date(now));
  const allocatedDuties = settleDutySchedule(club, now);
  const resolvedDutySwaps = settleDutySwapRequests(club, now);
  const changedDutyNotices = settlePublishedDutyNotices(club, now);
  const removedWithdrawals = removeWithdrawnEventRegistrations(club);
  const initializedHistory = initializeCreditHistory(club, now);
  const recoveredTitles = await initializeGameTitleHistory(db, club, revision);
  const clearedInactivity = clearLegacyInactivity(club.games);
  const settledEvents = settleEndedEventRegistrations(club, now);
  const publishedQuestEvent = publishDailyQuestEvent(club, now);
  const changedRounds = settleRoundEventNotices(club, now);
  const initializedDebt = await initializeCreditDebtHistory(db, club, revision, now);
  const changedSharing = retireSharingRoles(club, now);
  const closedOffRooms = closeOffGameRooms(club, now, "all");
  const closedCardTables = closeRetiredCardTables(club, now);
  const advancedGames = settleTimedGameRooms(club, now);
  const settledForms = await settleExpiredFormAttempts(db, club, now);
  const clearedChat = pruneExpiredGameChat(club, now);
  const removedAssignmentScores = removeDeletedAssignmentScores(club);
  const configuredCbht = applyCurrentCbhtRule(club);
  const updatedAssignmentRates = applyDecemberAssignmentRates(club, now);
  return updatedMeetingSetup || restoredPeerSupport || closedMeetings || classifiedAttendanceSlip || updatedFormRecipients || closedBulletinMonth || changedHistoricalHours || inheritedHours || migratePhotoTimestamps || absentDuties || settledEvents || publishedQuestEvent ||
    removedInactiveDuties || allocatedDuties || resolvedDutySwaps || changedDutyNotices || removedWithdrawals || initializedHistory || clearedInactivity || changedRounds || changedSharing ||
    closedOffRooms || closedCardTables || advancedGames ||
    initializedDebt || settledForms || clearedChat || removedAssignmentScores || configuredCbht || updatedAssignmentRates || recoveredTitles;
}

export type ClubStateRow = { payload: string; revision: number };
type ClubSnapshot = { club: Club; revision: number };
export class ClubNotReadyError extends Error {
  constructor() {
    super(
      "BĐH chưa thiết lập Nhịp Đội. Vui lòng quay lại sau khi chủ quản trị hoàn tất hồ sơ.",
    );
  }
}
export async function readState(ownerId: string, canInitialize: boolean, { refreshWorkspace = false, startingRow }: {
  refreshWorkspace?: boolean;
  startingRow?: ClubStateRow | null;
} = {}): Promise<ClubSnapshot> {
  const db = env.DB;
  if (!db) throw new Error("Cơ sở dữ liệu chưa được kết nối.");
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = attempt === 0 && startingRow !== undefined ? startingRow
      : await db.prepare("SELECT payload,revision FROM club_state WHERE id='main'").first<ClubStateRow>();
    if (!row) {
      if (!canInitialize) throw new ClubNotReadyError();
      await db.prepare("INSERT OR IGNORE INTO club_state (id,payload,revision) VALUES ('main',?,0)")
        .bind(JSON.stringify(createClub(ownerId))).run();
      continue;
    }
    const club = withClubAccountAccess(JSON.parse(row.payload) as Club);
    const timedChanges = await updateTimedRules(db, club, row.revision);
    const draftClearance = clearRequestedDutyDraft(club);
    const mediaBefore = refreshWorkspace ? bulletinMediaIds(club) : undefined;
    const bulletinChanges = refreshWorkspace && pruneBulletinState(club);
    const weekChanges = refreshWorkspace && syncWeeks(club);
    if (!timedChanges && !draftClearance && !bulletinChanges && !weekChanges) return { club, revision: row.revision };
    const removedObjects = bulletinChanges && mediaBefore ? removedBulletinKeys(mediaBefore, club) : [];
    if (await writeState(club, row.revision, removedObjects, undefined, undefined, draftClearance)) return { club, revision: row.revision + 1 };
  }
  throw new Error("Dữ liệu Đội vừa thay đổi, vui lòng thử lại.");
}
type WorkspaceChange = FormAnswerWrite | { deleteForm: string } | { approveDutyEvidence: DutyPhotoApproval };
export async function writeState(club: Club, revision: number, removedObjects: string[] = [],
  itemReceipt?: NewCreditItemReceipt, change?: WorkspaceChange, draftClearance?: DutyDraftClearance) {
  const db = env.DB!;
  if (itemReceipt) await ensureCreditItemReceipts(db);
  const payload = JSON.stringify(club);
  const sql = "UPDATE club_state SET payload=?,revision=revision+1 WHERE id='main' AND revision=?";
  const update = itemReceipt
    ? db.prepare(sql + " AND NOT EXISTS(SELECT 1 FROM credit_item_receipts WHERE operation_id=?)").bind(payload, revision, itemReceipt.operationId)
    : draftClearance?.count && draftClearance.id !== dutyDraftClearanceId
      ? db.prepare(sql + " AND NOT EXISTS(SELECT 1 FROM club_week_trash WHERE id=?)").bind(payload, revision, draftClearance.id)
    : db.prepare(sql).bind(payload, revision);
  const statements = [update];
  statements.push(...await creditHistoryWrites(db, club.games, revision + 1, payload));
  if (itemReceipt) statements.push(writeCreditItemReceipt(db, itemReceipt, revision + 1, payload));
  if (change && "approveDutyEvidence" in change) {
    statements.push(approvePendingDutyPhoto(db, change.approveDutyEvidence, revision + 1, payload));
  } else if (change && "deleteForm" in change) {
    statements.push(db.prepare(`DELETE FROM club_form_answers WHERE form_id=?
      AND EXISTS (SELECT 1 FROM club_state WHERE id='main' AND revision=? AND payload=?)`)
      .bind(change.deleteForm, revision + 1, payload));
  } else if (change) statements.push(db.prepare(`INSERT INTO club_form_answers (form_id, member_id, answers)
    SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM club_state WHERE id='main' AND revision=? AND payload=?)` +
    (change.replace ? " ON CONFLICT(form_id, member_id) DO UPDATE SET answers=excluded.answers" : ""))
    .bind(change.formId, change.responseKey ?? change.memberId, JSON.stringify(change.answers), revision + 1, payload));
  if (removedObjects.length) statements.push(queuePhotoDeletions(db, removedObjects, revision + 1, payload));
  if (draftClearance?.count) statements.push(db.prepare(`INSERT OR IGNORE INTO club_week_trash
    (id,week_start,week_end,created_at,source_revision,removed_weeks,removed_entries,removed_shifts,removed_assignments,payload)
    SELECT ?,?,?,?,?,0,0,0,?,? WHERE EXISTS (SELECT 1 FROM club_state WHERE id='main' AND revision=? AND payload=?)`)
    .bind(draftClearance.id, draftClearance.week, draftClearance.end, new Date(draftClearance.at).toISOString(), revision,
      draftClearance.count, JSON.stringify({ shifts: draftClearance.shifts }), revision + 1, payload));
  const r = statements.length > 1 ? (await db.batch(statements))[0] : await update.run();
  if (r.meta.changes) clearPendingCreditEntries(club.games);
  return r.meta.changes > 0;
}
export async function mutate<T>(
  owner: string | (ClubSnapshot & { userId: string }),
  operation: (club: Club) => T,
  canInitialize = false,
  extraPhotoKeys?: (club: Club) => ReadonlySet<string>,
  changeFor?: (result: T) => WorkspaceChange | undefined,
  dutyArchiveFor?: (result: T) => DutyDraftClearance,
) {
  const ownerId = typeof owner === "string" ? owner : owner.userId;
  for (let i = 0; i < 5; i++) {
    const { club, revision } = i === 0 && typeof owner !== "string" ? owner : await readState(ownerId, canInitialize);
    settleBulletinMonthScores(club);
    const mediaBefore = bulletinMediaIds(club);
    const photosBefore = extraPhotoKeys?.(club);
    syncWeeks(club);
    pruneBulletinState(club);
    const result = operation(club);
    const removedObjects = removedBulletinKeys(mediaBefore, club);
    if (photosBefore?.size && extraPhotoKeys) {
      const photosAfter = extraPhotoKeys(club);
      for (const key of photosBefore) if (!photosAfter.has(key)) removedObjects.push(key);
    }
    if (await writeState(club, revision, removedObjects, undefined, changeFor?.(result), dutyArchiveFor?.(result)))
      return { club, revision: revision + 1, result, removedObjects };
  }
  throw new Error("Có người đang cập nhật cùng lúc. Vui lòng thử lại.");
}
export async function synchronizeGameRooms(now: number) {
  if (!gameplayEnabled || !env.DB) return false;
  const row = await env.DB.prepare("SELECT payload,revision FROM club_state WHERE id='main'").first<ClubStateRow>();
  if (!row) return false;
  const club = withClubAccountAccess(JSON.parse(row.payload) as Club);
  return settleTimedGameRooms(club, now) && writeState(club, row.revision);
}

export async function synchronize() {
  const db = env.DB;
  if (!db) return false;
  const row = await db.prepare(
    "SELECT payload,revision FROM club_state WHERE id='main'",
  ).first<ClubStateRow>();
  if (!row) return false;
  const club = withClubAccountAccess(JSON.parse(row.payload) as Club);
  const mediaBefore = bulletinMediaIds(club);
  const expired = pruneBulletinState(club);
  const settled = await updateTimedRules(db, club, row.revision);
  const draftClearance = clearRequestedDutyDraft(club);
  if (syncWeeks(club) || expired || settled || draftClearance)
    return writeState(club, row.revision, removedBulletinKeys(mediaBefore, club), undefined, undefined, draftClearance);
  return false;
}
