import { NextRequest, NextResponse } from "next/server";
import { fail, readBody } from "@/lib/wedding/api";
import { addDays, addMonths, expandEvents, todayKST, weekday } from "@/lib/wedding/dates";
import { habitActiveOn } from "@/lib/wedding/habits";
import { holidaysIn } from "@/lib/wedding/holidays";
import { calendarMarks } from "@/lib/wedding/marks";
import {
  getSettings,
  listDdays,
  listEvents,
  listHabits,
  listMembers,
  listTodos,
  listTrips,
  memberByWidgetToken,
  setHabitCheck,
  setTodoDone,
} from "@/lib/wedding/store";
import { US_COLOR } from "@/lib/wedding/types";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };
const BAD_TOKEN = () => fail("위젯 주소가 바뀌었어요. 앱의 '우리' 탭에서 다시 복사해주세요.", 401);

/** 그 사람이 위젯에서 볼 수 있는 오늘 할일·습관(본인 것 + '우리' 것). */
async function todayFor(memberId: number) {
  const today = todayKST();
  const mine = (o: number | null) => o === null || o === memberId;
  const [todos, habits] = await Promise.all([listTodos(today, today, memberId), listHabits(today, today)]);
  return {
    date: today,
    todos: todos.filter((t) => mine(t.ownerId)).map((t) => ({ id: t.id, title: t.title, done: t.done })),
    habits: habits
      .filter((h) => mine(h.ownerId) && habitActiveOn(h, today))
      .map((h) => ({ id: h.id, title: h.title, done: h.checks.includes(today) })),
  };
}

const MARK_COLOR = "#ff9f1c";
const HOLIDAY_COLOR = "#e2553f";

/**
 * 홈 화면 달력 위젯용: 이번 달 달력 6주(일요일 시작) 동안의 날짜별 표시 + 일정.
 * 앱의 캘린더 화면(전체 보기)과 같은 내용이다. 할일은 넣지 않는다.
 */
async function calendarFor(offset: number) {
  const today = todayKST();
  const month = addMonths(today.slice(0, 7), offset);
  const first = `${month}-01`;
  const from = addDays(first, -weekday(first));
  const to = addDays(from, 41);
  const [events, members, ddays, settings, trips] = await Promise.all([
    listEvents(),
    listMembers(),
    listDdays(),
    getSettings(),
    listTrips(),
  ]);
  const color = (ownerId: number | null) =>
    ownerId === null ? US_COLOR : (members.find((m) => m.id === ownerId)?.color ?? "#a0a8b5");
  const days: Record<string, { t: string; c: string; mark?: true }[]> = {};
  const push = (k: string, item: { t: string; c: string; mark?: true }) => (days[k] ??= []).push(item);
  const holidays = holidaysIn(from, to);
  for (const [k, name] of holidays) push(k, { t: name, c: HOLIDAY_COLOR, mark: true });
  const marks = calendarMarks({ weddingDate: settings.weddingDate, startDate: settings.startDate, ddays, trips }, from, to);
  for (const [k, list] of marks) for (const t of list) push(k, { t, c: MARK_COLOR, mark: true });
  for (const o of expandEvents(events, from, to)) {
    const c = o.event.color ?? color(o.event.ownerId);
    for (let k = o.start < from ? from : o.start; k <= o.end && k <= to; k = addDays(k, 1)) push(k, { t: o.event.title, c });
  }
  return { today, month, from, days, holidays: Object.fromEntries(holidays) };
}

/**
 * 아이폰 잠금화면 위젯(Scriptable)이 읽어가는 오늘의 할일·습관.
 * ?view=cal 이면 홈 화면 달력 위젯용 이번 달 달력(&offset=-1 지난달, 1 다음달).
 * 로그인 쿠키 대신 개인 비밀 토큰(?t=)으로 그 사람 것과 '우리' 것만 돌려준다.
 */
export async function GET(req: NextRequest) {
  const memberId = await memberByWidgetToken(req.nextUrl.searchParams.get("t") ?? "");
  if (!memberId) return BAD_TOKEN();
  if (req.nextUrl.searchParams.get("view") === "cal") {
    const offset = Math.max(-12, Math.min(12, Math.trunc(Number(req.nextUrl.searchParams.get("offset")) || 0)));
    return NextResponse.json(await calendarFor(offset), NO_STORE);
  }
  return NextResponse.json(await todayFor(memberId), NO_STORE);
}

/** 위젯을 눌러 열리는 체크 목록에서 오늘 할일·습관 체크. { kind: "todo"|"habit", id, done } → 새 목록 */
export async function POST(req: NextRequest) {
  const memberId = await memberByWidgetToken(req.nextUrl.searchParams.get("t") ?? "");
  if (!memberId) return BAD_TOKEN();
  const b = await readBody(req);
  const id = Number(b.id);
  const done = b.done === true;
  const now = await todayFor(memberId);
  // 오늘 이 사람에게 보이는 항목만 바꿀 수 있다.
  if (b.kind === "todo" && now.todos.some((t) => t.id === id)) await setTodoDone(id, done, memberId);
  else if (b.kind === "habit" && now.habits.some((h) => h.id === id)) await setHabitCheck(id, now.date, done);
  else return fail("항목을 찾을 수 없어요.", 404);
  return NextResponse.json(await todayFor(memberId), NO_STORE);
}
