import test from "node:test";
import assert from "node:assert/strict";
import { createClub, type Assignment, type Member } from "../lib/club";
import { retainLegacyDutyPhotoTimes, settleMissedDutySubmissions } from "../lib/duty-submissions";

test("Published duty auto-absence requires both timely submissions from the configured start week", () => {
  const club = createClub("test-submissions");
  const start = Date.parse("2026-11-30T08:00:00+07:00");
  const deadline = Date.parse("2026-12-01T11:30:00+07:00");
  const recap = { text: "Hỗ trợ ca trực", submittedAt: new Date(deadline - 1000).toISOString(), updatedAt: new Date(deadline - 100).toISOString() };
  const assignment = (id: string, details: Partial<Assignment> = {}): Assignment =>
    ({ memberId: id, result: "unverified", ...details });
  const rows = [
    assignment("both-received", { firstEvidenceSubmittedAt: start + 10, recap }),
    assignment("photo-missing", { recap }),
    assignment("recap-missing", { result: "completed", firstEvidenceSubmittedAt: start + 100 }),
    assignment("both-missing", { firstEvidenceSubmittedAt: deadline }),
    assignment("excused", { result: "excused" }),
    assignment("legacy-photo", { recap }),
  ];
  club.members = [...rows, assignment("admin"), assignment("draft"), assignment("old"), assignment("cancelled"), assignment("late-scan")]
    .map(({ memberId }): Member => ({
      id: memberId, userId: memberId, name: memberId, studentId: memberId, role: memberId === "admin" ? "admin" : "member",
      joined: "2026-01-01", active: true, availability: [], extraDuties: false,
    }));
  const previous = assignment("old");
  const draft = assignment("draft");
  const cancelled = assignment("cancelled");
  const administrative = assignment("admin");
  club.schedules = [{ month: "2026-11", published: true, shifts: [
    { id: "previous", date: "2026-11-29", period: "am", startTime: "08:00", assignments: [previous] },
    { id: "today", date: "2026-11-30", period: "am", startTime: "08:00", assignments: [...rows, administrative] },
    { id: "draft", date: "2026-11-30", period: "am", draft: true, assignments: [draft] },
    { id: "cancelled", date: "2026-11-30", period: "am", cancelled: true, assignments: [cancelled] },
  ] }];
  retainLegacyDutyPhotoTimes(club, [
    { shiftId: "today", memberId: "legacy-photo", submittedAt: start + 41 * 60_000 },
    { shiftId: "today", memberId: "both-received", submittedAt: start + 50_000 },
  ]);
  assert.equal(club.dutyPhotoTimestampsMigrated, true);
  assert.equal(rows[0].firstEvidenceSubmittedAt, start + 10);
  assert.equal(rows[5].late, undefined);
  assert.equal(settleMissedDutySubmissions(club, start + 86_400_000), false);
  assert.equal(settleMissedDutySubmissions(club, deadline - 1), false);
  assert.equal(settleMissedDutySubmissions(club, deadline), true);
  assert.deepEqual(rows.map(row => [row.result, row.missedDutySubmissions]), [
    ["unverified", undefined], ["unexcused", "photo"], ["unexcused", "recap"], ["unexcused", "both"],
    ["excused", undefined], ["unverified", undefined],
  ]);
  assert.deepEqual([previous, draft, cancelled, administrative].map(row => row.result), Array(4).fill("unverified"));
  rows[1].result = "completed";
  assert.equal(settleMissedDutySubmissions(club, deadline + 1), false);
  assert.equal(rows[1].result, "completed");
  const lateScan = assignment("late-scan");
  club.schedules[0].shifts[1].assignments.push(lateScan);
  assert.equal(settleMissedDutySubmissions(club, Date.parse("2026-12-21T00:00:00+07:00")), false);
  assert.equal(lateScan.result, "unverified");
});
