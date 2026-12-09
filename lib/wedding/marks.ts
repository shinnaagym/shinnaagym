// 달력에 함께 표시하는 표시(결혼식·자동 기념일·디데이·여행 기간) — 앱 캘린더와 홈 화면 달력 위젯이 같이 쓴다.
import { addDays, anniversaries, nextYearlyOccurrence } from "./dates.ts";
import type { WeddingDday } from "./types.ts";

export interface MarkSource {
  weddingDate: string | null;
  startDate: string | null;
  ddays: WeddingDday[];
  trips: { title: string; startDate: string; endDate: string }[];
}

/** [from, to] 범위의 날짜별 표시 문구(예: "💒 결혼식", "✈️ 대구여행"). */
export function calendarMarks(src: MarkSource, from: string, to: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (k: string, label: string) => map.set(k, [...(map.get(k) ?? []), label]);
  if (src.weddingDate && src.weddingDate >= from && src.weddingDate <= to) add(src.weddingDate, "💒 결혼식");
  if (src.startDate) for (const a of anniversaries(src.startDate, from, to)) add(a.date, `${a.emoji} ${a.title}`);
  for (const d of src.ddays) {
    const k = d.yearly ? nextYearlyOccurrence(d.date, from) : d.date;
    if (k >= from && k <= to) add(k, `${d.emoji} ${d.title}`);
  }
  // 여행 기간은 매일 표시
  for (const t of src.trips) {
    for (let k = t.startDate > from ? t.startDate : from; k <= t.endDate && k <= to; k = addDays(k, 1)) {
      add(k, `✈️ ${t.title}`);
    }
  }
  return map;
}
