import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { applyAction, type Identity } from "../lib/actions";
import { attendanceScorePoints } from "../lib/activity";
import { bulletinView, type BulletinConfirmationMode, type BulletinPost } from "../lib/bulletin";
import { settleBulletinMonthScores } from "../lib/bulletin-score";
import { createClub, newEntry, rulesFor, scoreFor, weeklyScoreFor, type Member, type Week } from "../lib/club";
import { makeReport } from "../lib/excel";
import { scoreDetails } from "../lib/score-details";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { monthlyScoreboard, workspaceView } from "../lib/workspace-view";

function member(id: string, changes?: Partial<Member>): Member {
  return {
    id, name: id, userId: `bulletin-account-${id}`, studentId: `BT-${id}`, role: "member", active: true,
    joined: "2020-01-01", availability: [], extraDuties: false, ...changes,
  };
}

function identity(person: Member): Identity {
  return { userId: person.userId!, displayName: person.name, email: "" };
}

test("An archived bulletin confirmation stays credited even if the post was archived before the confirmation request", () => {
  const admin = member("admin", { role: "admin" });
  const completed = member("completed");
  const partial = member("partial");
  const club = createClub(admin.userId!);
  club.members = [admin, completed, partial];
  const createdAt = Date.parse("2026-12-01T12:00:00+07:00");
  const archivedAt = createdAt + 86_400_000;
  const startsAt = archivedAt + 86_400_000;
  club.bulletinPosts = [{
    id: "archived-confirmation", title: "Bài đã lưu trữ", content: "", createdAt, archivedAt, createdBy: admin.id, revision: 1,
    confirmation: { mode: "both", startsAt }, likedBy: [completed.id, partial.id],
    comments: [{ id: "confirm-archive", memberId: completed.id, createdAt: createdAt + 1, content: "Đã đọc" }],
  }];
  assert.equal(settleBulletinMonthScores(club, Date.parse("2027-01-01T00:00:00+07:00")), true);
  assert.deepEqual(club.bulletinMonthScores?.["2026-12"], [
    { memberId: completed.id, required: 1, confirmed: 1, points: 1 },
  ]);
});

test("Full monthly meeting attendance earns the configured attendance bonus after month-end", t => {
  const month = "2026-12";
  const followingMonth = Date.parse("2027-01-01T00:00:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now: followingMonth - 1 });
  const admin = member("admin", { role: "admin" });
  const full = member("full");
  const partial = member("partial");
  const newMember = member("new", { joined: "2026-12-10" });
  const club = createClub(admin.userId!);
  club.members = [admin, full, partial, newMember];
  const meeting = (id: string, meetingDate: string, entries: Week["entries"], cancelled = false): Week => ({
    id, meetingDate, time: "18:00", location: "Phòng họp", cancelled, closed: true, entries,
  });
  club.weeks = [
    meeting("2026-11-30", "2026-12-02", [{ ...newEntry(full.id), passed: true }, { ...newEntry(partial.id), passed: true }]),
    meeting("2026-12-14", "2026-12-16", [{ ...newEntry(full.id), formPassed: true },
      { ...newEntry(partial.id), status: "absent", absent: true }, { ...newEntry(newMember.id), passed: true }]),
    meeting("2026-12-21", "2026-12-23", [], true),
  ];
  assert.equal(rulesFor(club, month).monthlyMeetingBonus, 0.5);
  assert.equal(scoreFor(club, full.id, month).monthlyMeetingBonus, undefined);
  applyAction(club, identity(admin), "settings", { rule: { ...rulesFor(club, month), month, monthlyMeetingBonus: 0.75 } });
  t.mock.timers.setTime(followingMonth);
  assert.equal(attendanceScorePoints(scoreFor(club, full.id, month), month), 0.75);
  assert.equal(scoreFor(club, partial.id, month).monthlyMeetingBonus, undefined);
  assert.equal(scoreFor(club, newMember.id, month).monthlyMeetingBonus, 0.75);
  assert.equal(scoreFor(club, full.id, "2027-01").monthlyMeetingBonus, undefined);
  assert.equal(scoreFor(club, full.id, month, club.weeks[0].id).monthlyMeetingBonus, undefined);
  assert.equal(monthlyScoreboard(club, month).find(row => row.memberId === full.id)?.monthlyMeetingBonus, 0.75);
  assert.ok(scoreDetails(club, full, { month }).lines.some(line => line.label.endsWith("Họp đầy đủ trong tháng") && line.points === 0.75));
  club.weeks[1].closed = false;
  assert.equal(scoreFor(club, full.id, month).monthlyMeetingBonus, undefined);
});

test("BĐH can choose each confirmation mode, and members receive only their confirmation state", () => {
  const admin = member("admin", { role: "admin" });
  const viewer = member("viewer");
  const club = createClub(admin.userId!);
  club.members = [admin, viewer];
  const run = (person: Member, action: string, data: Record<string, unknown>) =>
    applyAction(club, identity(person), action, data);

  const message = { title: "Thông báo mới", content: "Đọc nội dung cuối bài", id: "confirm-bulletin" };
  assert.throws(() => run(viewer, "saveBulletinPost", { ...message, confirmationMode: "like" }), /Chỉ BĐH/);
  assert.throws(() => run(admin, "saveBulletinPost", { ...message, confirmationMode: "anything" }), /hợp lệ/);

  for (const mode of ["like", "comment", "both", "either"] as const satisfies readonly BulletinConfirmationMode[]) {
    const postId = `confirm-bulletin-${mode}`;
    const commentId = `confirm-comment-${mode}`;
    const confirmed = () => workspaceNotificationsFor(club, viewer.id)
      .some(notice => notice.kind === "bulletin" && notice.postId === postId && notice.confirmed);
    run(admin, "saveBulletinPost", { ...message, id: postId, confirmationMode: mode });
    const mine = bulletinView(club, admin).posts.find(post => post.id === postId)!;
    const theirs = bulletinView(club, viewer).posts.find(post => post.id === postId)!;
    assert.equal(mine.confirmationMode, mode);
    assert.equal("confirmationMode" in theirs, false);
    assert.equal("confirmation" in theirs, false);
    assert.equal(confirmed(), false);

    run(viewer, "setBulletinLike", { postId, liked: true });
    assert.equal(confirmed(), mode === "like" || mode === "either");
    run(viewer, "commentOnBulletin", { postId, id: commentId, content: "Đã đọc" });
    assert.equal(confirmed(), true);
    run(viewer, "setBulletinLike", { postId, liked: false });
    assert.equal(confirmed(), mode === "comment" || mode === "either");
    run(viewer, "deleteBulletinComment", { postId, commentId });
    assert.equal(confirmed(), false);
  }
  run(admin, "saveBulletinPost", { ...message, id: "confirm-bulletin-both", revision: 1, confirmationMode: "" });
  assert.equal(club.bulletinPosts!.find(post => post.id === "confirm-bulletin-both")?.confirmation, undefined);
});

test("Monthly confirmations apply the missing-post thresholds and reconcile the attendance cap in Excel", async t => {
  const admin = member("admin", { role: "admin" });
  const all = member("all");
  const one = member("one");
  const two = member("two");
  const three = member("three", { committees: ["cs"] });
  const none = member("none");
  const newMember = member("new", { joined: "2026-12-20" });
  const noAccount = member("pending", { userId: undefined });
  const club = createClub(admin.userId!);
  club.members = [admin, all, one, two, three, none, newMember, noAccount];
  club.monthlyCreditAwards = [{ memberId: all.id, month: "2026-12", pointCents: 100 }];
  club.bulletinPosts = Array.from({ length: 9 }, (_, index): BulletinPost => {
    const createdAt = Date.parse(`2026-12-0${index + 1}T12:00:00+07:00`);
    const likedBy = [all, one, two, three].slice(0, Math.min(4, 9 - index)).map(person => person.id);
    return {
      id: `bulletin-december-${index}`, content: "Thông báo", title: "Thông báo", revision: 1,
      createdAt, createdBy: admin.id, likedBy, confirmation: { mode: "like", startsAt: createdAt },
      archivedAt: index === 0 ? Date.parse("2026-12-20T12:00:00+07:00") : undefined,
    };
  });
  const first = club.bulletinPosts[0];
  const last = club.bulletinPosts.at(-1)!;
  first.confirmation!.mode = "both";
  first.comments = [all, one, two, three].map(person => ({
    id: `comment-${person.id}`, memberId: person.id, content: "Đã đọc", createdAt: first.createdAt! + 1,
  }));
  const januaryPost = Date.parse("2027-01-01T09:00:00+07:00");
  const unpublishedPost = Date.parse("2026-12-20T09:00:00+07:00");
  club.bulletinPosts.push(
    { ...last, id: "legacy-no-score", confirmation: undefined, likedBy: [] },
    { ...last, id: "future-announcement", publishAt: januaryPost, confirmation: { mode: "like", startsAt: januaryPost }, likedBy: [] },
    { ...last, id: "archived-unpublished", publishAt: unpublishedPost, confirmation: { mode: "like", startsAt: unpublishedPost },
      archivedAt: Date.parse("2026-12-19T09:00:00+07:00"), likedBy: [] },
  );

  const month = "2026-12";
  const cutoff = Date.parse("2027-01-01T00:00:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now: cutoff - 1 });
  assert.equal(settleBulletinMonthScores(club, cutoff - 1), false);
  assert.equal(scoreFor(club, all.id, month).points, 2);
  assert.equal(scoreFor(club, one.id, month).points, 0);
  assert.equal(scoreFor(club, two.id, month).points, 0);
  assert.equal(attendanceScorePoints(scoreFor(club, three.id, month), month), -0.75);
  assert.equal(scoreFor(club, three.id, month).points, -0.75);
  assert.equal(scoreDetails(club, three, { month }).lines[0].points, -0.75);
  assert.equal(scoreDetails(club, all, { month }).lines[0].reason, "Đã xác nhận đủ 9/9 bài");
  assert.equal(settleBulletinMonthScores(club, cutoff), true);
  assert.deepEqual(club.bulletinMonthScores?.[month], [
    { memberId: all.id, required: 9, confirmed: 9, points: 1 },
    { memberId: one.id, required: 9, confirmed: 8, points: 0 },
    { memberId: two.id, required: 9, confirmed: 7, points: 0 },
    { memberId: three.id, required: 9, confirmed: 6, points: -0.75 },
    { memberId: none.id, required: 9, confirmed: 0, points: -2.25 },
  ]);
  assert.equal(scoreFor(club, all.id, month).points, 2);
  assert.equal(scoreFor(club, all.id, month).activityPoints.special, 0);
  assert.equal(attendanceScorePoints(scoreFor(club, all.id, month)), 2);
  assert.equal(weeklyScoreFor(club, all.id, "2026-12-28").bulletinPoints, 1);
  assert.ok(scoreDetails(club, one, { month }).lines.some(line => line.points === 0 && line.reason?.includes("Đã xác nhận 8/9 bài · Còn thiếu 1 bài")));
  assert.equal(scoreFor(club, one.id, month).points, 0);
  assert.equal(scoreFor(club, two.id, month).points, 0);
  assert.equal(weeklyScoreFor(club, three.id, "2026-12-28").bulletinPoints, -0.75);
  assert.equal(scoreFor(club, none.id, month).points, -2);
  assert.equal(scoreFor(club, newMember.id, month).points, 0);
  assert.equal("bulletinMonthScores" in workspaceView(club, identity(all), 1).club, false);
  assert.deepEqual(scoreDetails(club, three, { month }).lines[0], {
    label: "Điểm chuyên cần · Điểm bảng tin", date: "2026-12-31", points: -0.75,
    reason: "Đã xác nhận 6/9 bài · Còn thiếu 3 bài",
  });

  const awardedAt = Date.parse("2026-12-04T12:00:00+07:00");
  club.monthlyCreditUses = [{ memberId: all.id, month, units: 5 }];
  club.games = { wallets: {}, rooms: [], exchangeReceipts: [
    { operationId: "game-award", memberId: all.id, month, at: awardedAt,
      spentCents: 2_222_000, pointCents: 100, balanceChangeCents: -2_222_000 },
    { operationId: "game-use", memberId: all.id, month, at: awardedAt + 1,
      units: 5, earnedCents: 450_000, balanceChangeCents: 450_000 },
  ] };
  club.assignmentActivityRecords = [{ assignmentId: "attendance-test-homework", memberId: all.id, month,
    title: "Bài ôn tập", history: [{
      at: awardedAt, reviewerId: admin.id, points: 0.5, delta: 0.5, errors: 0, feedback: "", reason: "reviewed",
    }] }];
  const monthly = scoreFor(club, all.id, month);
  assert.equal(monthly.assignmentActivityPoints, 0.5);
  assert.equal(attendanceScorePoints(monthly), 2);
  assert.equal(monthly.points, 2);
  assert.equal(attendanceScorePoints({ creditPoints: 1, bulletinPoints: -2, assignmentActivityPoints: 0.25 }), -0.75);
  assert.equal(attendanceScorePoints({ creditPoints: 1, bulletinPoints: -2, assignmentActivityPoints: -1.25 }), -2);
  const beforeMonthlyCap = { creditPoints: 1, bulletinPoints: 1, assignmentActivityPoints: 0.25, attendancePointsSpent: 0.5 };
  assert.equal(attendanceScorePoints(beforeMonthlyCap, "2026-11"), 1.5);
  assert.equal(attendanceScorePoints(beforeMonthlyCap, month), 1.75);
  assert.equal(weeklyScoreFor(club, all.id, "2026-11-30").points, 1.5);
  assert.equal(weeklyScoreFor(club, all.id, "2026-12-28").points, 1);
  const detail = scoreDetails(club, all, { month });
  assert.equal(detail.lines.reduce((sum, line) => sum + line.points, 0), 2);
  assert.equal(detail.lines.find(line => line.label.endsWith("Giới hạn tháng"))?.points, -0.25);

  applyAction(club, identity(admin), "setScoreColumnOrder", { period: "monthly", order: ["attendance", "total", "completed"] });
  applyAction(club, identity(admin), "setScoreColumnOrder", { period: "weekly", order: ["completed", "total"] });
  assert.throws(() => applyAction(club, identity(all), "setScoreColumnOrder", { period: "monthly", order: ["total"] }), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(admin), "setScoreColumnOrder", { period: "monthly", order: ["total", "total"] }), /không hợp lệ|chưa hợp lệ/);
  assert.deepEqual(workspaceView(club, identity(all), 1).club.scoreColumnOrders, {
    monthly: ["attendance", "total", "completed"], weekly: ["completed", "total"],
  });

  const reportClub = workspaceView(club, identity(admin), 1).club;
  const { buffer } = await makeReport(reportClub, month, "2027-01-01");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as Parameters<typeof workbook.xlsx.load>[0]);
  const sheet = workbook.getWorksheet("Điểm")!;
  const headings = sheet.getRow(3).values as string[];
  const row = (person: Member) => sheet.getRows(4, sheet.rowCount)!.find(entry => entry.getCell(2).value === person.studentId)!;
  assert.deepEqual(headings.slice(5, 8), ["Điểm chuyên cần", "Tổng điểm", "Điểm tham gia trực"]);
  assert.equal(row(all).getCell(headings.indexOf("Điểm riêng")).value, 0);
  assert.equal(row(all).getCell(headings.indexOf("Điểm chuyên cần")).value, 2);
  assert.equal(row(all).getCell(headings.indexOf("Tổng điểm")).value, 2);
  assert.match(String(row(all).getCell(headings.indexOf("Lý do")).value), /Giới hạn chuyên cần · Từ −2 đến \+2 điểm mỗi tháng/);
  assert.match(String(row(all).getCell(headings.indexOf("Lý do")).value), /Điểm bảng tin.*Đã xác nhận đủ 9\/9 bài/);
  assert.equal(row(three).getCell(headings.indexOf("Điểm chuyên cần")).value, -0.75);
  assert.equal(row(three).getCell(headings.indexOf("Điểm trừ")).value, 0);
  assert.match(String(row(three).getCell(headings.indexOf("Lý do")).value), /Điểm bảng tin.*Còn thiếu 3/);
  assert.equal(row(none).getCell(headings.indexOf("Điểm chuyên cần")).value, -2);

  club.bulletinPosts = club.bulletinPosts.filter(post => post.id === "future-announcement");
  assert.equal(settleBulletinMonthScores(club, cutoff + 86_400_000), false);
  assert.equal(scoreFor(club, all.id, month).points, 2);
  assert.equal(scoreFor(club, three.id, month).points, -0.75);
});

test("One fully confirmed post earns a point, a miss voids the preview, and only posts published that month count", t => {
  const admin = member("admin", { role: "admin" });
  const viewer = member("viewer");
  const club = createClub(admin.userId!);
  club.members = [admin, viewer];
  const november = "2026-11", december = "2026-12", january = "2027-01";
  const at = (date: string) => Date.parse(date + "T00:00:00+07:00");
  const post = (id: string, date: string, liked: boolean): BulletinPost => ({
    id, title: id, content: id, revision: 1, createdBy: admin.id, createdAt: at(date),
    likedBy: liked ? [viewer.id] : [], confirmation: { mode: "like", startsAt: at(date) },
  });
  const decemberPosts = [true, true, false, true, true].map((liked, index) =>
    post("december-" + index, `2026-12-0${index + 1}`, liked));
  const previousMonthPost = post("november", "2026-11-30", false);
  previousMonthPost.confirmation!.startsAt = at("2026-12-02");
  const scheduled = { ...post("january-scheduled", "2027-01-01", true), createdAt: at("2026-12-31"), publishAt: at("2027-01-01") };
  const nextPost = post("january-next", "2027-01-02", true);
  club.bulletinPosts = [nextPost, scheduled, ...decemberPosts.slice().reverse(), previousMonthPost];
  club.bulletinMonthScores = { [november]: [{ memberId: viewer.id, required: 3, confirmed: 0, points: -0.75 }] };

  t.mock.timers.enable({ apis: ["Date"], now: at("2026-12-01") });
  const points = (month = december) => scoreFor(club, viewer.id, month).bulletinPoints ?? 0;
  for (const [offset, expected] of [1, 1, 0, 0, 0].entries()) {
    t.mock.timers.setTime(at(`2026-12-0${offset + 1}`));
    assert.equal(points(), expected, `day ${offset + 1}`);
  }
  assert.equal(points(november), -0.75);

  t.mock.timers.setTime(at("2027-01-01"));
  assert.equal(settleBulletinMonthScores(club, Date.now()), true);
  assert.equal(points(january), 1);
  decemberPosts[2].likedBy = [viewer.id];
  assert.equal(points(), 0);
  t.mock.timers.setTime(at("2027-01-02"));
  assert.equal(points(january), 1);
});
