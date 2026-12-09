import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "./dates.ts";
import { habitActiveOn, habitStreak, weekdaysLabel } from "./habits.ts";

const base = { weekdays: "135", startDate: "2026-12-01", endDate: null };

test("habitActiveOn: 요일과 기간", () => {
  assert.equal(habitActiveOn(base, "2026-12-07"), true); // 월
  assert.equal(habitActiveOn(base, "2026-12-08"), false); // 화
  assert.equal(habitActiveOn(base, "2026-11-30"), false); // 시작 전
  assert.equal(habitActiveOn({ ...base, endDate: "2026-12-08" }, "2026-12-09"), false);
});

test("weekdaysLabel", () => {
  assert.equal(weekdaysLabel("0123456"), "매일");
  assert.equal(weekdaysLabel("12345"), "평일");
  assert.equal(weekdaysLabel("60"), "주말");
  assert.equal(weekdaysLabel("0135"), "월·수·금·일");
});

test("habitStreak: 하는 날만 세고 오늘 미완료면 어제부터", () => {
  const h = { id: 1, ownerId: null, title: "x", color: null, ...base, checks: ["2026-12-02", "2026-12-04", "2026-12-07"] };
  assert.equal(habitStreak(h, "2026-12-08", addDays), 3); // 화(쉬는 날) → 월, 금, 수
  assert.equal(habitStreak(h, "2026-12-09", addDays), 3); // 수 아직 안 함 → 어제부터
  assert.equal(habitStreak({ ...h, checks: ["2026-12-07"] }, "2026-12-08", addDays), 1);
});
