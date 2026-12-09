import { NextRequest, NextResponse } from "next/server";
import { fail, readBody } from "@/lib/wedding/api";
import { todayKST } from "@/lib/wedding/dates";
import { habitActiveOn } from "@/lib/wedding/habits";
import { listHabits, listTodos, memberByWidgetToken, setHabitCheck, setTodoDone } from "@/lib/wedding/store";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };
const BAD_TOKEN = () => fail("위젯 주소가 바뀌었어요. 앱의 '우리' 탭에서 다시 복사해주세요.", 401);

/** 그 사람이 위젯에서 볼 수 있는 오늘 할일·습관(본인 것 + '우리' 것). */
async function todayFor(memberId: number) {
  const today = todayKST();
  const mine = (o: number | null) => o === null || o === memberId;
  const [todos, habits] = await Promise.all([listTodos(today, today), listHabits(today, today)]);
  return {
    date: today,
    todos: todos.filter((t) => mine(t.ownerId)).map((t) => ({ id: t.id, title: t.title, done: t.done })),
    habits: habits
      .filter((h) => mine(h.ownerId) && habitActiveOn(h, today))
      .map((h) => ({ id: h.id, title: h.title, done: h.checks.includes(today) })),
  };
}

/**
 * 아이폰 잠금화면 위젯(Scriptable)이 읽어가는 오늘의 할일·습관.
 * 로그인 쿠키 대신 개인 비밀 토큰(?t=)으로 그 사람 것과 '우리' 것만 돌려준다.
 */
export async function GET(req: NextRequest) {
  const memberId = await memberByWidgetToken(req.nextUrl.searchParams.get("t") ?? "");
  if (!memberId) return BAD_TOKEN();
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
  if (b.kind === "todo" && now.todos.some((t) => t.id === id)) await setTodoDone(id, done);
  else if (b.kind === "habit" && now.habits.some((h) => h.id === id)) await setHabitCheck(id, now.date, done);
  else return fail("항목을 찾을 수 없어요.", 404);
  return NextResponse.json(await todayFor(memberId), NO_STORE);
}
