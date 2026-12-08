import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { applyAction, type Identity } from "../lib/actions";
import { attendanceScorePoints } from "../lib/activity";
import { bulletinView, type BulletinConfirmationMode, type BulletinPost } from "../lib/bulletin";
import { settleBulletinMonthScores } from "../lib/bulletin-score";
import { createClub, scoreFor, weeklyScoreFor, type Member } from "../lib/club";
import { makeReport } from "../lib/excel";
import { scoreDetails } from "../lib/score-details";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { workspaceView } from "../lib/workspace-view";

function member(id: string, changes?: Partial<Member>): Member {
  return {
    id, name: id, userId: `bulletin-account-${id}`, studentId: `BT-${id}`, role: "member", active: true,
    joined: "2020-01-01", availability: [], extraDuties: false, ...changes,
  };
}

function identity(person: Member): Identity {
  return { userId: person.userId!, displayName: person.name, email: "" };
}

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

test("Consecutive confirmations contribute to attendance once and include the reason in Excel", async t => {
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
    if (index >= 7) likedBy.push(three.id);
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
  assert.equal(scoreFor(club, three.id, month).points, 1);
  assert.match(scoreDetails(club, all, { month }).lines[0].reason ?? "", /Tạm tính/);
  assert.equal(settleBulletinMonthScores(club, cutoff), true);
  assert.deepEqual(club.bulletinMonthScores?.[month], [
    { memberId: all.id, required: 9, confirmed: 9, points: 1, consecutive: 9 },
    { memberId: three.id, required: 9, confirmed: 8, points: 1, consecutive: 2 },
  ]);
  assert.equal(scoreFor(club, all.id, month).points, 2);
  assert.equal(scoreFor(club, all.id, month).activityPoints.special, 0);
  assert.equal(attendanceScorePoints(scoreFor(club, all.id, month)), 2);
  assert.equal(weeklyScoreFor(club, all.id, "2026-12-28").bulletinPoints, 1);
  assert.equal(scoreFor(club, one.id, month).points, 0);
  assert.equal(scoreFor(club, two.id, month).points, 0);
  assert.equal(weeklyScoreFor(club, three.id, "2026-12-28").bulletinPoints, 1);
  assert.equal(scoreFor(club, none.id, month).points, 0);
  assert.equal(scoreFor(club, newMember.id, month).points, 0);
  assert.equal("bulletinMonthScores" in workspaceView(club, identity(all), 1).club, false);
  assert.deepEqual(scoreDetails(club, three, { month }).lines[0], {
    label: "Điểm chuyên cần · Điểm bảng tin", date: "2026-12-31", points: 1,
    reason: "Đã xác nhận 2 bài liên tiếp",
  });

  const awardedAt = Date.parse("2026-12-04T12:00:00+07:00");
  club.games = { wallets: {}, rooms: [], exchangeReceipts: [{
    operationId: "game-award", memberId: all.id, month, at: awardedAt,
    spentCents: 2_222_000, pointCents: 100, balanceChangeCents: -2_222_000,
  }] };
  club.assignmentActivityRecords = [{ assignmentId: "attendance-test-homework", memberId: all.id, month,
    title: "Bài ôn tập", history: [{
      at: awardedAt, reviewerId: admin.id, points: 0.25, delta: 0.25, errors: 0, feedback: "", reason: "reviewed",
    }] }];
  const monthly = scoreFor(club, all.id, month);
  assert.equal(monthly.assignmentActivityPoints, 0.25);
  assert.equal(attendanceScorePoints(monthly), 2);
  assert.equal(monthly.points, 2);
  assert.equal(attendanceScorePoints({ creditPoints: 1, bulletinPoints: -2, assignmentActivityPoints: 0.25 }), -0.75);
  assert.equal(attendanceScorePoints({ creditPoints: 1, bulletinPoints: -2, assignmentActivityPoints: -1.25 }), -2);
  assert.equal(attendanceScorePoints({ creditPoints: 1, bulletinPoints: 1, assignmentActivityPoints: 1, attendancePointsSpent: 0.25 }), 1.75);
  assert.equal(weeklyScoreFor(club, all.id, "2026-11-30").points, 1.25);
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
  assert.match(String(row(all).getCell(headings.indexOf("Lý do")).value), /Điểm bảng tin.*9 bài liên tiếp/);
  assert.equal(row(three).getCell(headings.indexOf("Điểm chuyên cần")).value, 1);
  assert.equal(row(three).getCell(headings.indexOf("Điểm trừ")).value, 0);
  assert.match(String(row(three).getCell(headings.indexOf("Lý do")).value), /Điểm bảng tin.*2 bài liên tiếp/);

  club.bulletinPosts = club.bulletinPosts.filter(post => post.id === "future-announcement");
  assert.equal(settleBulletinMonthScores(club, cutoff + 86_400_000), false);
  assert.equal(scoreFor(club, all.id, month).points, 2);
  assert.equal(scoreFor(club, three.id, month).points, 1);
});

test("Two consecutive posts award one point, the next missed post resets it, and a new month starts a new streak", t => {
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
  for (const [offset, expected] of [0, 1, 0, 0, 1].entries()) {
    t.mock.timers.setTime(at(`2026-12-0${offset + 1}`));
    assert.equal(points(), expected, `day ${offset + 1}`);
  }
  assert.equal(points(november), -0.75);

  t.mock.timers.setTime(at("2027-01-01"));
  assert.equal(settleBulletinMonthScores(club, Date.now()), true);
  assert.equal(points(january), 0);
  decemberPosts[4].likedBy = [];
  assert.equal(points(), 1);
  t.mock.timers.setTime(at("2027-01-02"));
  assert.equal(points(january), 1);
});
