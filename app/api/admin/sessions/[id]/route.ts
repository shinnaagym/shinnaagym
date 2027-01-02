import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { deleteSession, getDayHours, updateSession } from "@/lib/schedule";
import { skipRecurringOccurrence } from "@/lib/recurring-events";
import { isValidDateKey } from "@/lib/date";
import { query } from "@/lib/db";
import { recordUndo, type UndoOp } from "@/lib/undo";
import type { ClassSessionRow, PtType, ReservationRow, SessionStatus } from "@/lib/db";

const VALID_STATUSES: SessionStatus[] = ["reserved", "no_show", "cancelled", "done"];
const VALID_PT_TYPES: PtType[] = ["1:1", "2:1"];

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const body = (await req.json().catch(() => null)) as
    | {
        status?: unknown;
        memo?: unknown;
        coachId?: unknown;
        ptType?: unknown;
        date?: unknown;
        hour?: unknown;
        minute?: unknown;
      }
    | null;

  const status =
    typeof body?.status === "string" && VALID_STATUSES.includes(body.status as SessionStatus)
      ? (body.status as SessionStatus)
      : undefined;
  const memo = typeof body?.memo === "string" ? body.memo : undefined;
  const coachId =
    typeof body?.coachId === "number" && Number.isInteger(body.coachId)
      ? body.coachId
      : undefined;
  const ptType =
    typeof body?.ptType === "string" && VALID_PT_TYPES.includes(body.ptType as PtType)
      ? (body.ptType as PtType)
      : undefined;
  const sessionDate =
    typeof body?.date === "string" && isValidDateKey(body.date) ? body.date : undefined;
  const sessionHour =
    typeof body?.hour === "number" && Number.isInteger(body.hour) ? body.hour : undefined;
  const sessionMinute =
    typeof body?.minute === "number" && Number.isInteger(body.minute) && body.minute >= 0 && body.minute <= 59
      ? body.minute
      : undefined;

  const before = (
    await query<ClassSessionRow>(`SELECT * FROM class_sessions WHERE id = $1`, [idNum])
  ).rows[0];
  if (!before) {
    return NextResponse.json({ error: "일정을 찾을 수 없습니다." }, { status: 404 });
  }
  if (status === "done" && before.entry_type !== "memo") {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  // 일정을 다른 날짜·시간으로 옮길 때도(POST의 같은 검사 참고), 실제 수업·
  // 상담·체험은 그 날짜의 실제 운영시간(토요일·공휴일 15시 마감 포함) 안으로만
  // 이동할 수 있게 한다.
  if (
    (before.entry_type === "session" || before.entry_type === "consultation" || before.entry_type === "trial") &&
    (sessionDate !== undefined || sessionHour !== undefined)
  ) {
    const targetDate = sessionDate ?? before.session_date;
    const targetHour = sessionHour ?? before.session_hour;
    const hours = await getDayHours(targetDate);
    if (hours.closed || targetHour < hours.start || targetHour >= hours.end) {
      return NextResponse.json({ error: "영업 시간을 벗어난 시간이에요." }, { status: 400 });
    }
  }

  try {
    await updateSession(idNum, {
      status,
      memo,
      coachId,
      ptType,
      sessionDate,
      sessionHour,
      sessionMinute,
    });

    const prevValues: Record<string, unknown> = {};
    if (status !== undefined) prevValues.status = before.status;
    if (memo !== undefined) prevValues.memo = before.memo;
    if (coachId !== undefined) prevValues.coach_id = before.coach_id;
    if (ptType !== undefined) prevValues.pt_type = before.pt_type;
    if (sessionDate !== undefined) prevValues.session_date = before.session_date;
    if (sessionHour !== undefined) prevValues.session_hour = before.session_hour;
    if (sessionMinute !== undefined) prevValues.session_minute = before.session_minute;
    await recordUndo(`${before.session_date} ${before.session_hour}시 일정 수정`, [
      { op: "update", table: "class_sessions", id: idNum, data: prevValues },
    ]);
  } catch (err: unknown) {
    if (typeof err === "object" && err !== null && "code" in err && (err as { code: string }).code === "23505") {
      return NextResponse.json({ error: "이미 일정이 있는 시간이에요." }, { status: 409 });
    }
    console.error(err);
    return NextResponse.json({ error: "이동 중 오류가 발생했습니다." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const before = (
    await query<ClassSessionRow>(`SELECT * FROM class_sessions WHERE id = $1`, [idNum])
  ).rows[0];
  // 사전예약 폼(공개 예약 페이지)을 통해 자동으로 잡힌 칸이면, 연결된
  // reservations 행도 함께 지워야 한다 — 일정만 지우고 이 행을 남겨두면
  // getTakenSlots가 그 reservations 행을 영원히 "마감"으로 집계해, 삭제한
  // 시간대가 예약 페이지에서 계속 막혀 보인다.
  const linkedReservation = (
    await query<ReservationRow>(`SELECT * FROM reservations WHERE class_session_id = $1`, [idNum])
  ).rows[0];
  await deleteSession(idNum);
  if (linkedReservation) {
    await query(`DELETE FROM reservations WHERE id = $1`, [linkedReservation.id]);
  }
  if (before) {
    const ops: UndoOp[] = [{ op: "insert", table: "class_sessions", data: before }];
    if (linkedReservation) ops.push({ op: "insert", table: "reservations", data: linkedReservation });
    await recordUndo(`${before.session_date} ${before.session_hour}시 일정 삭제`, ops);
    // 정기 일정이 채워 넣은 칸(정상적으로는 'blocked', 과거 버그로 'memo'로
    // 들어간 것도 있을 수 있음)이었다면, 다음 스케줄표 조회 때
    // ensureRecurringEventSessions가 이 자리를 다시 채우지 않도록 기록한다.
    // skipRecurringOccurrence는 memo 텍스트와 이름이 같은 활성 정기 일정이
    // 없으면 아무 일도 하지 않으므로, 일반 개인 메모·수업불가를 지워도 안전하다.
    if (before.entry_type === "memo" || before.entry_type === "blocked") {
      await skipRecurringOccurrence(before.memo, before.session_date, before.coach_id);
    }
  }
  return NextResponse.json({ ok: true });
}
