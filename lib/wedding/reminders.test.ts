import { test } from "node:test";
import assert from "node:assert/strict";
import { activityMessage, dailyReminders } from "./reminders.ts";
import type { WeddingEvent } from "./types.ts";

const settings = { weddingDate: null, startDate: "2025-11-07", title: "" };
const ev = (o: Partial<WeddingEvent>): WeddingEvent => ({
  id: 1, title: "x", ownerId: null, allDay: true, startDate: "2026-12-08", startTime: null,
  endDate: "2026-12-08", endTime: null, repeat: "none", lunar: false, color: null, memo: "", ...o,
});

test("400일 3일 전 알림", () => {
  // 400일 = 2025-11-07 + 399일 = 2026-12-11
  const r = dailyReminders("2026-12-08", [1, 2], settings, [], [], []);
  const d = r.filter((x) => x.pref === "dday");
  assert.equal(d.length, 1);
  assert.equal(d[0].title, "♡ 400일까지 3일 남았어요 ❤️");
  assert.equal(d[0].body, "함께한 시간이 쌓여가고 있어요");
  assert.deepEqual(d[0].to, [1, 2]);
});

test("당일 문구와 2일 전엔 알림 없음", () => {
  assert.equal(dailyReminders("2026-12-11", [1], settings, [], [], [])[0].title, "♡ 오늘은 400일이에요 🎉");
  assert.equal(dailyReminders("2026-12-09", [1], settings, [], [], []).length, 0);
});

test("일정은 개인/우리 구분해서 보냄", () => {
  const r = dailyReminders("2026-12-08", [1, 2], { ...settings, startDate: null }, [], [
    ev({ id: 1, title: "웨딩홀 상담", ownerId: null, allDay: false, startTime: "14:00" }),
    ev({ id: 2, title: "회식", ownerId: 2 }),
  ], []);
  const m1 = r.find((x) => x.to[0] === 1)!;
  const m2 = r.find((x) => x.to[0] === 2)!;
  assert.equal(m1.body, "오후 2:00 웨딩홀 상담");
  assert.equal(m2.title, "📅 오늘 일정 2개가 있어요");
});

test("상대방 지출 기록 알림 문구", () => {
  const m = activityMessage("expenses", { category: "데이트", amount: 45000, memo: "" }, "수댕");
  assert.equal(m?.title, "💸 수댕님이 지출을 기록했어요");
  assert.equal(m?.body, "데이트 45,000원");
  assert.equal(activityMessage("nope", {}, "a"), null);
});
