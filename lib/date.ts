import { BOOKING_START_DATE, BOOKING_WINDOW_DAYS } from "./constants";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Today's date in KST (Asia/Seoul), as a YYYY-MM-DD key, independent of server TZ. */
export function koreaTodayKey(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return dateKey(kst.getUTCFullYear(), kst.getUTCMonth() + 1, kst.getUTCDate());
}

/** Whether an ISO timestamp is more than `days` days in the past. */
export function isMoreThanDaysAgo(isoTimestamp: string, days: number): boolean {
  return new Date(isoTimestamp).getTime() < Date.now() - days * 24 * 60 * 60 * 1000;
}

/** 임의의 타임스탬프(예: members.created_at)를 KST 기준 YYYY-MM-DD 키로
    바꾼다. koreaTodayKey()는 "지금"만 다루므로, 과거 시각에는 이 함수를 쓴다. */
export function toKoreaDateKey(isoTimestamp: string): string {
  const kst = new Date(new Date(isoTimestamp).getTime() + 9 * 60 * 60 * 1000);
  return dateKey(kst.getUTCFullYear(), kst.getUTCMonth() + 1, kst.getUTCDate());
}

/** Adds `days` calendar days to a YYYY-MM-DD key and returns a new key. */
export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/** 월요일을 0으로 하는 요일 인덱스(0=월 ~ 6=일). 코치 근무시간
    (coach_working_hours.weekday_starts/ends, 월~금만 5칸)과 같은 기준이다. */
export function weekdayIndexMonFirst(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (dt.getUTCDay() + 6) % 7;
}

/** Returns the Monday (YYYY-MM-DD) of the week containing `key`. */
export function mondayOfWeek(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = weekday === 0 ? -6 : 1 - weekday; // 월요일로 이동
  return addDaysToKey(key, diff);
}

/** Current month in KST as a YYYY-MM key. */
export function koreaCurrentMonthKey(): string {
  return koreaTodayKey().slice(0, 7);
}

export function isValidMonthKey(key: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(key)) return false;
  const month = Number(key.slice(5, 7));
  return month >= 1 && month <= 12;
}

/** Adds `months` calendar months to a YYYY-MM key. */
export function addMonthsToKey(key: string, months: number): string {
  const [y, m] = key.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  return `${newYear}-${pad(newMonth)}`;
}

/** Adds `months` calendar months to a full YYYY-MM-DD key. 날짜가 대상 달의
    말일을 넘어가면(예: 1/31 + 1개월) JS Date의 기본 동작대로 다음 달로
    자연스레 넘어간다(측정 알림처럼 대략의 주기만 맞으면 되는 용도라 굳이
    말일로 고정하지 않는다). */
export function addMonthsToDateKey(key: string, months: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** "YYYY-MM" 하나를 [해당 월 1일, 다음 달 1일) 범위로 바꾼다 — timestamptz 컬럼을
    `to_char(컬럼, 'YYYY-MM') = $1`로 거르던 쿼리를 `컬럼 >= $1 AND 컬럼 < $2`
    범위 비교로 바꿀 때 쓴다(to_char/timezone 변환 함수는 STABLE이라 인덱스를
    못 타지만, 원본 컬럼에 대한 범위 비교는 일반 인덱스를 그대로 쓸 수 있다). */
export function monthKeyRange(yearMonth: string): [string, string] {
  return [`${yearMonth}-01`, `${addMonthsToKey(yearMonth, 1)}-01`];
}

/** 여러 "YYYY-MM"이 연속된 달일 때(예: 최근 N개월 추이), 전체를 아우르는
    [첫 달 1일, 마지막 달 다음 달 1일) 범위로 바꾼다. */
export function monthKeysRange(yearMonths: string[]): [string, string] {
  const sorted = [...yearMonths].sort();
  return [`${sorted[0]}-01`, `${addMonthsToKey(sorted[sorted.length - 1], 1)}-01`];
}

/** Current hour of day (0-23) in KST. */
export function koreaCurrentHour(): number {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.getUTCHours();
}

/** Whether `key` falls within [max(today, BOOKING_START_DATE), BOOKING_START_DATE + BOOKING_WINDOW_DAYS] in KST. */
export function isWithinBookingWindow(key: string): boolean {
  if (!isValidDateKey(key)) return false;
  const today = koreaTodayKey();
  const minDate = today > BOOKING_START_DATE ? today : BOOKING_START_DATE;
  const maxDate = addDaysToKey(BOOKING_START_DATE, BOOKING_WINDOW_DAYS);
  return key >= minDate && key <= maxDate;
}

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

/** "YYYY-MM-DD" 키의 요일 한 글자(월~일)를 반환한다. */
export function weekdayLabelForDateKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_LABELS[(dt.getUTCDay() + 6) % 7];
}

export function formatHourMinute(hour: number, minute: number): string {
  return minute > 0 ? `${hour}시${minute}분` : `${hour}시`;
}

/** "오후 2시"처럼 오전/오후를 붙인 12시간제 표기 — 문자 안내 문구에 쓴다. */
export function formatAmPmHourMinute(hour: number, minute: number): string {
  const period = hour < 12 ? "오전" : "오후";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute > 0 ? `${period} ${h12}시${minute}분` : `${period} ${h12}시`;
}
