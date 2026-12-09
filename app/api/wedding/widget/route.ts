import { NextRequest, NextResponse } from "next/server";
import { fail } from "@/lib/wedding/api";
import { todayKST } from "@/lib/wedding/dates";
import { habitActiveOn } from "@/lib/wedding/habits";
import { listHabits, listTodos, memberByWidgetToken } from "@/lib/wedding/store";

export const dynamic = "force-dynamic";

/**
 * 아이폰 잠금화면 위젯(Scriptable)이 읽어가는 오늘의 할일·습관.
 * 로그인 쿠키 대신 개인 비밀 토큰(?t=)으로 그 사람 것과 '우리' 것만 돌려준다.
 */
export async function GET(req: NextRequest) {
  const memberId = await memberByWidgetToken(req.nextUrl.searchParams.get("t") ?? "");
  if (!memberId) return fail("위젯 주소가 바뀌었어요. 앱의 '우리' 탭에서 다시 복사해주세요.", 401);
  const today = todayKST();
  const mine = (o: number | null) => o === null || o === memberId;
  const [todos, habits] = await Promise.all([listTodos(today, today), listHabits(today, today)]);
  return NextResponse.json(
    {
      date: today,
      todos: todos.filter((t) => mine(t.ownerId)).map((t) => ({ title: t.title, done: t.done })),
      habits: habits
        .filter((h) => mine(h.ownerId) && habitActiveOn(h, today))
        .map((h) => ({ title: h.title, done: h.checks.includes(today) })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
