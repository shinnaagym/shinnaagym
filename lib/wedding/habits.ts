// 할일·습관 공용 계산(클라이언트/서버 양쪽에서 쓴다).
import { weekday } from "./dates.ts";
import type { WeddingHabit } from "./types.ts";

export const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

/** 그 날짜가 습관을 하는 날인지(기간 안 + 정한 요일). */
export function habitActiveOn(h: Pick<WeddingHabit, "weekdays" | "startDate" | "endDate">, date: string): boolean {
  if (date < h.startDate) return false;
  if (h.endDate && date > h.endDate) return false;
  return h.weekdays.includes(String(weekday(date)));
}

/** "매일" / "평일" / "주말" / "월·수·금" */
export function weekdaysLabel(weekdays: string): string {
  const days = [...new Set(weekdays.split(""))].sort().join("");
  if (days === "0123456") return "매일";
  if (days === "12345") return "평일";
  if (days === "06") return "주말";
  // 월요일부터 보여준다
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => days.includes(String(d)))
    .map((d) => WEEKDAY_LABELS[d])
    .join("·");
}

/** 오늘까지 연속으로 체크한 날 수(하는 날만 센다, 오늘을 아직 안 했으면 어제부터). */
export function habitStreak(h: WeddingHabit, today: string, addDays: (k: string, n: number) => string): number {
  const set = new Set(h.checks);
  let n = 0;
  let k = today;
  if (!set.has(k)) k = addDays(k, -1);
  for (let i = 0; i < 366 && k >= h.startDate; i++, k = addDays(k, -1)) {
    if (!habitActiveOn(h, k)) continue;
    if (!set.has(k)) break;
    n++;
  }
  return n;
}
