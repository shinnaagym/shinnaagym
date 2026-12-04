import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { isValidDateKey } from "@/lib/date";
import { getDailyScheduleMemos, setDailyScheduleMemo } from "@/lib/daily-schedule-memos";
import { dailyMemoLineText } from "@/lib/daily-memo-checklist";
import { skipRecurringMemoOccurrence } from "@/lib/recurring-events";

/** 날짜 칸 바로 아래 메모 저장 — 빈 문자열을 보내면 그 날짜의 메모를 지운다. */
export async function PUT(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { date?: unknown; content?: unknown } | null;
  const date = typeof body?.date === "string" && isValidDateKey(body.date) ? body.date : null;
  const content = typeof body?.content === "string" ? body.content : null;
  if (!date || content === null) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  // 정기 일정(as_memo)이 채워 넣은 줄을 관리자가 완전히 지웠는지(체크만
  // 해제한 게 아니라) 확인한다 — 안 그러면 다음 스케줄표 조회 때
  // ensureRecurringEventSessions가 그 줄을 다시 채워 넣는다.
  const before = (await getDailyScheduleMemos([date]))[date] ?? "";
  const beforeTexts = new Set(
    before
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .map(dailyMemoLineText),
  );
  const afterTexts = new Set(
    content
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .map(dailyMemoLineText),
  );
  const removedTexts = Array.from(beforeTexts).filter((t) => !afterTexts.has(t));

  await setDailyScheduleMemo(date, content);
  await Promise.all(removedTexts.map((text) => skipRecurringMemoOccurrence(text, date)));

  return NextResponse.json({ ok: true });
}
