// 결혼 준비 사이트용 날짜 유틸(순수 함수, 클라이언트에서도 사용).
import type { RepeatRule, WeddingEvent } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

export function toKey(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

function parse(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromDate(dt: Date): string {
  return toKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(key: string, days: number): string {
  const dt = parse(key);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromDate(dt);
}

export function diffDays(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function weekday(key: string): number {
  return parse(key).getUTCDay(); // 0=일
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function weekdayLabel(key: string): string {
  return WEEKDAYS[weekday(key)];
}

export function isDateKey(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = parse(v);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isMonthKey(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

export function isTime(v: unknown): v is string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

/** KST 기준 오늘 YYYY-MM-DD */
export function todayKST(): string {
  return fromDate(new Date(Date.now() + 9 * 3_600_000));
}

/** "2026년 12월 11일 (금)" */
export function formatLongDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일 (${weekdayLabel(key)})`;
}

/** "2026. 12. 18." */
export function formatDotDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return `${y}. ${m}. ${d}.`;
}

/** "오전 10:00" */
export function formatTime(t: string): string {
  const [h, mi] = t.split(":").map(Number);
  const period = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${period} ${h12}:${pad(mi)}`;
}

export function formatWon(n: number): string {
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
}

/** D-day 표기: 오늘이면 D-DAY, 지난 날은 D+n(시작한 날 기준 1일째부터 세는 기념일 방식이 아니라 단순 차이). */
export function ddayLabel(target: string, today: string, countFromOne = false): string {
  const diff = diffDays(today, target);
  if (diff === 0) return countFromOne ? "D+1" : "D-DAY";
  if (diff > 0) return `D-${diff}`;
  return `D+${-diff + (countFromOne ? 1 : 0)}`;
}

/** 매년 반복되는 기념일(생일 등)의 다음 날짜. 2/29는 평년엔 2/28로. */
export function nextYearlyOccurrence(date: string, today: string): string {
  const [, m, d] = date.split("-").map(Number);
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const day = Math.min(d, daysInMonth(`${y}-${pad(m)}`));
    const key = toKey(y, m, day);
    if (key >= today) return key;
  }
  return date;
}

function occurrenceOn(startDate: string, repeat: RepeatRule, n: number): string | null {
  if (repeat === "daily") return addDays(startDate, n);
  if (repeat === "weekly") return addDays(startDate, n * 7);
  const [y, m, d] = startDate.split("-").map(Number);
  const month = addMonths(`${y}-${pad(m)}`, repeat === "monthly" ? n : n * 12);
  // 31일 반복처럼 그 달에 없는 날은 건너뛴다(대부분의 캘린더 앱과 동일).
  if (d > daysInMonth(month)) return null;
  return `${month}-${pad(d)}`;
}

export interface EventOccurrence {
  event: WeddingEvent;
  start: string;
  end: string;
}

/** [rangeStart, rangeEnd] 범위(포함)와 겹치는 일정 발생 목록. 반복 일정은 펼친다. */
export function expandEvents(events: WeddingEvent[], rangeStart: string, rangeEnd: string): EventOccurrence[] {
  const out: EventOccurrence[] = [];
  for (const ev of events) {
    const span = Math.max(0, diffDays(ev.startDate, ev.endDate));
    if (ev.lunar && ev.repeat === "yearly") {
      for (const start of lunarYearlyStarts(ev.startDate, addDays(rangeStart, -span), rangeEnd)) {
        const end = addDays(start, span);
        if (end >= rangeStart) out.push({ event: ev, start, end });
      }
      continue;
    }
    if (ev.repeat === "none") {
      if (ev.startDate <= rangeEnd && ev.endDate >= rangeStart) {
        out.push({ event: ev, start: ev.startDate, end: ev.endDate });
      }
      continue;
    }
    // 범위 시작 근처부터 탐색해 반복 횟수를 줄인다.
    let n = 0;
    const gap = diffDays(ev.startDate, rangeStart) - span;
    if (gap > 0) {
      if (ev.repeat === "daily") n = gap;
      else if (ev.repeat === "weekly") n = Math.floor(gap / 7);
      else if (ev.repeat === "monthly") n = Math.max(0, Math.floor(gap / 31) - 1);
      else n = Math.max(0, Math.floor(gap / 366) - 1);
    }
    for (let guard = 0; guard < 500; guard++, n++) {
      const start = occurrenceOn(ev.startDate, ev.repeat, n);
      if (start === null) continue;
      if (start > rangeEnd) break;
      const end = addDays(start, span);
      if (end >= rangeStart) out.push({ event: ev, start, end });
    }
  }
  return out.sort(
    (a, b) =>
      a.start.localeCompare(b.start) ||
      Number(b.event.allDay) - Number(a.event.allDay) ||
      (a.event.startTime ?? "").localeCompare(b.event.startTime ?? ""),
  );
}

/** 매년 반복 날짜의 특정 연도 발생일. 2/29는 평년엔 2/28로. */
export function occurrenceInYear(date: string, year: string): string {
  const [, m, d] = date.split("-").map(Number);
  const mm = String(m).padStart(2, "0");
  return toKey(Number(year), m, Math.min(d, daysInMonth(`${year}-${mm}`)));
}

export interface Anniversary {
  title: string;
  date: string;
  emoji: string;
  kind: "days" | "years";
}

/**
 * 처음 만난 날 기준 기념일(100일 단위, N주년) 중 [from, to] 범위에 드는 것.
 * 만난 날을 1일째로 세는 방식이라 100일 = 만난 날 + 99일(홈의 D+ 표기와 같은 기준).
 */
export function anniversaries(startDate: string, from: string, to: string): Anniversary[] {
  const out: Anniversary[] = [];
  const first = Math.max(1, Math.ceil((diffDays(startDate, from) + 1) / 100));
  for (let n = first; ; n++) {
    const date = addDays(startDate, n * 100 - 1);
    if (date > to) break;
    if (date >= from) {
      out.push({ title: `${(n * 100).toLocaleString("ko-KR")}일`, date, emoji: n % 10 === 0 ? "🎉" : "💕", kind: "days" });
    }
  }
  const startYear = Number(startDate.slice(0, 4));
  for (let y = Math.max(startYear + 1, Number(from.slice(0, 4))); y <= Number(to.slice(0, 4)); y++) {
    const date = occurrenceInYear(startDate, String(y));
    if (date >= from && date <= to) {
      out.push({ title: `${y - startYear}주년`, date, emoji: "💍", kind: "years" });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * 반복 투자·적금의 회차 날짜 중 [from, to] 범위(포함)에 드는 것.
 * 매달·매년은 그 달에 없는 날(31일 등)이면 말일로 당긴다. end(포함)가 있으면 거기까지.
 */
export function savingDates(
  start: string,
  repeat: "none" | "weekly" | "monthly" | "yearly",
  from: string,
  to: string,
  end: string | null = null,
): string[] {
  const last = end && end < to ? end : to;
  if (repeat === "none") return start >= from && start <= last ? [start] : [];
  const out: string[] = [];
  const [, , d] = start.split("-").map(Number);
  for (let n = 0; n < 5000; n++) {
    let date: string;
    if (repeat === "weekly") {
      date = addDays(start, n * 7);
    } else {
      const month = addMonths(start.slice(0, 7), repeat === "monthly" ? n : n * 12);
      date = `${month}-${pad(Math.min(d, daysInMonth(month)))}`;
    }
    if (date > last) break;
    if (date >= from) out.push(date);
  }
  return out;
}

/** 큰 금액을 억·만 단위로: 468000000 → "4억 6,800만원", 3000000 → "300만원". */
export function formatEok(n: number): string {
  const v = Math.round(n);
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  const eok = Math.floor(a / 100_000_000);
  const man = Math.floor((a % 100_000_000) / 10_000);
  const won = a % 10_000;
  const parts: string[] = [];
  if (eok) parts.push(`${eok.toLocaleString("ko-KR")}억`);
  if (man) parts.push(`${man.toLocaleString("ko-KR")}만`);
  if (won || parts.length === 0) parts.push(won.toLocaleString("ko-KR"));
  return `${sign}${parts.join(" ")}원`;
}

/** startMonth부터 endMonth까지(포함) 매달 day일(없으면 말일) 날짜 목록. */
export function monthlyDates(startMonth: string, endMonth: string, day: number): string[] {
  const out: string[] = [];
  for (let m = startMonth; m <= endMonth && out.length < 600; m = addMonths(m, 1)) {
    out.push(`${m}-${pad(Math.min(day, daysInMonth(m)))}`);
  }
  return out;
}

let lunarFmt: Intl.DateTimeFormat | null | undefined;
const lunarCache = new Map<string, LunarDate | null>();

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  leap: boolean;
}

/** 양력 날짜의 한국 음력(단기력). 브라우저가 음력을 모르면 null. */
export function toLunar(key: string): LunarDate | null {
  if (lunarFmt === undefined) {
    try {
      lunarFmt = new Intl.DateTimeFormat("ko-KR-u-ca-dangi", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });
      const cal = lunarFmt.resolvedOptions().calendar;
      if (!cal.startsWith("dangi") && !cal.startsWith("chinese")) lunarFmt = null;
    } catch {
      lunarFmt = null;
    }
  }
  if (!lunarFmt) return null;
  const hit = lunarCache.get(key);
  if (hit !== undefined) return hit;
  const parts = lunarFmt.formatToParts(new Date(`${key}T00:00:00Z`));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const m = get("month");
  const year = Number(get("relatedYear") || get("year"));
  const month = Number(m.replace(/\D/g, ""));
  const day = Number(get("day"));
  const out = year && month && day ? { year, month, day, leap: /\D/.test(m) } : null;
  lunarCache.set(key, out);
  return out;
}

/** 음력 "M.D" — 윤달은 "윤M.D". 모르면 빈 문자열. */
export function lunarLabel(key: string): string {
  const l = toLunar(key);
  return l ? `${l.leap ? "윤" : ""}${l.month}.${l.day}` : "";
}

/**
 * 음력 날짜가 그 해(음력 year) 양력으로 언제인지. 윤달이 아닌 달 기준이고,
 * 그 해 그 달이 29일까지뿐이면 30일은 29일로 본다. 찾지 못하면 null.
 */
export function lunarToSolar(year: number, month: number, day: number): string | null {
  // 음력 year년 month월은 대략 양력 year년 1월 중순 ~ year+1년 2월 말 사이에 있다.
  const from = addDays(toKey(year, 1, 1), Math.max(0, (month - 1) * 29 - 20));
  let last: string | null = null;
  for (let k = from, i = 0; i < 120; k = addDays(k, 1), i++) {
    const l = toLunar(k);
    if (!l) return null;
    if (l.year > year || (l.year === year && !l.leap && l.month > month)) break;
    if (l.year === year && l.month === month && !l.leap) {
      if (l.day === day) return k;
      if (l.day <= day) last = k;
    }
  }
  return last;
}

/** 매년 음력 반복 일정: 원래 날짜의 음력 월·일이 [from, to] 사이에 오는 양력 날짜들. */
function lunarYearlyStarts(startDate: string, from: string, to: string): string[] {
  const base = toLunar(startDate);
  if (!base) return [startDate];
  const out: string[] = [];
  const y0 = Number(from.slice(0, 4)) - 1;
  const y1 = Number(to.slice(0, 4));
  for (let y = Math.max(base.year, y0); y <= y1; y++) {
    const k = y === base.year ? startDate : lunarToSolar(y, base.month, base.day);
    if (k && k >= startDate && k <= to) out.push(k);
  }
  return out;
}
