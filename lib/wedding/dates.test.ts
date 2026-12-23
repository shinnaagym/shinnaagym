import { test } from "node:test";
import assert from "node:assert/strict";
import { ddayLabel, expandEvents, formatEok, lunarLabel, lunarToSolar, monthlyDates, nextYearlyOccurrence, savingDates } from "./dates.ts";
import type { WeddingEvent } from "./types.ts";

const base: WeddingEvent = {
  id: 1, title: "t", ownerId: null, allDay: true, startDate: "2026-01-31", startTime: null,
  endDate: "2026-01-31", endTime: null, repeat: "none", lunar: false, color: null, memo: "",
};

test("ddayLabel", () => {
  assert.equal(ddayLabel("2026-12-18", "2026-12-07"), "D-11");
  assert.equal(ddayLabel("2026-12-07", "2026-12-07"), "D-DAY");
  assert.equal(ddayLabel("2025-11-07", "2026-12-07", true), "D+396");
});

test("monthly repeat skips months without the day", () => {
  const occ = expandEvents([{ ...base, repeat: "monthly" }], "2026-02-01", "2026-04-30");
  assert.deepEqual(occ.map((o) => o.start), ["2026-03-31"]);
});

test("weekly repeat and multi-day span overlap", () => {
  const ev = { ...base, startDate: "2026-12-01", endDate: "2026-12-02", repeat: "weekly" as const };
  const occ = expandEvents([ev], "2026-12-09", "2026-12-16");
  assert.deepEqual(occ.map((o) => o.start), ["2026-12-08", "2026-12-15"]);
});

test("non-repeating overlap", () => {
  assert.equal(expandEvents([base], "2026-02-01", "2026-02-28").length, 0);
  assert.equal(expandEvents([base], "2026-01-01", "2026-01-31").length, 1);
});

test("nextYearlyOccurrence", () => {
  assert.equal(nextYearlyOccurrence("1995-06-24", "2026-12-07"), "2027-06-24");
  assert.equal(nextYearlyOccurrence("1995-12-18", "2026-12-07"), "2026-12-18");
});

test("anniversaries count the first day as day 1 (100일 = +99일)", async () => {
  const { anniversaries } = await import("./dates.ts");
  const list = anniversaries("2025-11-07", "2026-01-01", "2026-12-31");
  assert.deepEqual(
    list.map((a) => `${a.title} ${a.date}`),
    ["100일 2026-02-14", "200일 2026-05-25", "300일 2026-09-02", "1주년 2026-11-07", "400일 2026-12-11"],
  );
  const y2027 = anniversaries("2025-11-07", "2027-01-01", "2027-12-31").map((a) => a.title);
  assert.deepEqual(y2027, ["500일", "600일", "700일", "2주년"]);
  const first = anniversaries("2025-11-07", "2025-01-01", "2025-12-31");
  assert.equal(first.length, 0);
});

test("반복 투자·적금 회차 날짜", () => {
  // 매달 31일 → 없는 달은 말일
  assert.deepEqual(savingDates("2026-01-31", "monthly", "2026-02-01", "2026-04-30"), ["2026-02-28", "2026-03-31", "2026-04-30"]);
  // 매주, 시작 전 범위는 빼고 끝나는 날까지만
  assert.deepEqual(savingDates("2026-12-03", "weekly", "2026-12-01", "2026-12-31", "2026-12-20"), ["2026-12-03", "2026-12-10", "2026-12-17"]);
  // 매년
  assert.deepEqual(savingDates("2025-03-10", "yearly", "2026-01-01", "2027-12-31"), ["2026-03-10", "2027-03-10"]);
  // 반복 안 함
  assert.deepEqual(savingDates("2026-12-05", "none", "2026-12-01", "2026-12-31"), ["2026-12-05"]);
  assert.deepEqual(savingDates("2026-12-05", "none", "2027-01-01", "2027-01-31"), []);
});

test("formatEok: 억/만원 단위로 읽기 쉽게", () => {
  assert.equal(formatEok(468000000), "4억 6,800만원");
  assert.equal(formatEok(540000000), "5억 4,000만원");
  assert.equal(formatEok(3000000), "300만원");
  assert.equal(formatEok(300000000), "3억원");
});

test("monthlyDates: 매달 같은 날, 없는 날은 말일", () => {
  const d = monthlyDates("2025-01", "2026-12", 1);
  assert.equal(d.length, 24);
  assert.equal(d[0], "2025-01-01");
  assert.equal(d[23], "2026-12-01");
  assert.deepEqual(monthlyDates("2025-01", "2025-03", 31), ["2025-01-31", "2025-02-28", "2025-03-31"]);
  assert.deepEqual(monthlyDates("2025-03", "2025-01", 1), []);
});

test("lunarLabel: 한국 음력", () => {
  assert.equal(lunarLabel("2026-02-17"), "1.1"); // 설날
  assert.equal(lunarLabel("2025-10-06"), "8.15"); // 추석
  assert.equal(lunarLabel("2025-07-25"), "윤6.1");
  assert.equal(lunarLabel("2026-12-23"), "11.15");
});

test("lunarToSolar / 음력 매년 반복", () => {
  assert.equal(lunarToSolar(2026, 1, 1), "2026-02-17");
  assert.equal(lunarToSolar(2025, 8, 15), "2025-10-06");
  assert.equal(lunarToSolar(2025, 12, 23), "2026-02-10");
  // 2025년 6월은 윤달이 있어도 평달 기준
  assert.equal(lunarToSolar(2025, 6, 1), "2025-06-25");
  const ev = {
    id: 1, title: "음력 생일", ownerId: null, allDay: true, startDate: "2025-10-06", startTime: null,
    endDate: "2025-10-06", endTime: null, repeat: "yearly" as const, lunar: true, color: null, memo: "",
  };
  const starts = expandEvents([ev], "2025-01-01", "2028-12-31").map((o) => o.start);
  assert.deepEqual(starts, starts.map((s) => s).sort());
  assert.equal(starts[0], "2025-10-06");
  assert.equal(starts.length, 4);
  for (const s of starts) assert.equal(lunarLabel(s), "8.15");
  // 시작일 이전 해에는 나오지 않는다
  assert.equal(expandEvents([ev], "2024-01-01", "2024-12-31").length, 0);
});
