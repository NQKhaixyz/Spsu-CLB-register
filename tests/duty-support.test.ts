import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member, type Shift } from "../lib/club";
import { addDutySupportCategory, dutyDailyMessage, dutySupportCategories, removeDutySupportCategory, saveDutySupport } from "../lib/duty-support";

function fixture() {
  const club = createClub("duty-support-owner");
  const person: Member = { id: "one", name: "Lê Bảo Ngọc", role: "member", studentId: "1", active: true,
    joined: "2026-01-01", availability: [], extraDuties: false };
  const second = { ...person, id: "two", name: "Lê Minh Hải" };
  club.members = [person, second];
  const base: Shift = { id: "morning", period: "am", slot: 1, date: "2026-12-21",
    assignments: [{ memberId: person.id, result: "unverified" }] };
  const secondShift: Shift = { ...base, id: "afternoon", period: "pm", slot: 3,
    assignments: [...base.assignments, { memberId: second.id, result: "unverified" }] };
  club.schedules = [{ month: "2026-12", published: true, shifts: [base, secondShift, {
    ...base, id: "cancelled", cancelled: true, support: { version: 1, counts: { intake: 20 } },
  }, { ...base, id: "draft", draft: true, support: { version: 1, counts: { intake: 30 } } }] }];
  const now = new Date("2026-12-21T17:45:00+07:00");
  function save(member: Member, shiftId: string, counts: object, expectedVersion = 0, at = now) {
    return saveDutySupport(club, member, false, { month: "2026-12", shiftId, counts, expectedVersion }, at);
  }
  return { club, person, second, save };
}

test("Daily duty messages combine the approved schedule by day, sum each category once per shift and use short names", () => {
  const { club, person, second, save } = fixture();
  const category = addDutySupportCategory(club, "  Hỗ trợ   thủ tục ");
  assert.equal(category, "Hỗ trợ thủ tục");
  assert.throws(() => addDutySupportCategory(club, "HỖ TRỢ THỦ TỤC"), /đã có/);
  const custom = club.dutySupportCategories![0].id;
  assert.equal(dutyDailyMessage(club, "2026-12-21"), "");
  save(person, "morning", { intake: 2, screening: 2 });
  save(second, "afternoon", { intake: 1, study: 1, [custom]: 1 });
  assert.equal(dutyDailyMessage(club, "2026-12-21"),
    "21/12/2026. Bảo Ngọc, Minh Hải.\nTiếp nhận (3 ca), Sàng lọc (2 ca), Học tập (1 ca), Hỗ trợ thủ tục (1 ca).");
  assert.equal(dutyDailyMessage(club, "2026-12-22"), "");
});

test("Only an assigned member within the recap window can save a kíp total, and outdated edits are rejected", () => {
  const { club, person, second, save } = fixture();
  assert.throws(() => save(second, "morning", { intake: 1 }), /chưa thể nhập/);
  assert.throws(() => save(person, "draft", { intake: 2 }), /chưa thể nhập/);
  assert.throws(() => save(person, "morning", { intake: 1 }, 0, new Date("2026-12-22T09:45:00+07:00")), /chưa thể nhập/);
  assert.throws(() => save(person, "morning", { intake: 0.5 }), /số nguyên/);
  assert.throws(() => save(person, "morning", { removed: 1 }), /số nguyên/);
  assert.ok(save(person, "afternoon", { intake: 1 }));
  assert.equal(save(person, "afternoon", { intake: 1 }), undefined);
  assert.throws(() => save(second, "afternoon", { intake: 2 }), /vừa thay đổi/);
  assert.ok(save(second, "afternoon", {}, 1));
  assert.match(dutyDailyMessage(club, "2026-12-21"), /Không có ca hỗ trợ/);
});

test("Removing a support type clears it from entry and preserves its reported count through subsequent saves", () => {
  const { club, person, save } = fixture();
  save(person, "morning", { intake: 2, screening: 2 });
  assert.equal(removeDutySupportCategory(club, "intake"), "Tiếp nhận");
  assert.equal(removeDutySupportCategory(club, "intake"), undefined);
  assert.equal(dutySupportCategories(club).some(category => category.id === "intake"), false);
  assert.throws(() => save(person, "morning", { intake: 4, screening: 2 }, 1), /vừa thay đổi/);
  save(person, "morning", { screening: 3 }, 1);
  assert.match(dutyDailyMessage(club, "2026-12-21"), /Tiếp nhận \(2 ca\), Sàng lọc \(3 ca\)/);
  assert.equal(addDutySupportCategory(club, "tiếp nhận"), "Tiếp nhận");
  assert.equal(dutySupportCategories(club).find(category => category.label === "Tiếp nhận")?.id, "intake");
});
