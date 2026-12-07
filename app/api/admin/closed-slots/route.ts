import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { addClosedSlot, listClosedSlots } from "@/lib/schedule";
import { recordUndo } from "@/lib/undo";

export async function GET() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const slots = await listClosedSlots();
  return NextResponse.json({ slots });
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as
    | { coachId?: unknown; weekday?: unknown; hour?: unknown }
    | null;
  const coachId = Number(body?.coachId);
  const weekday = Number(body?.weekday);
  const hour = Number(body?.hour);
  if (
    !Number.isInteger(coachId) ||
    !Number.isInteger(weekday) ||
    weekday < 0 ||
    weekday > 6 ||
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23
  ) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  try {
    const slot = await addClosedSlot(coachId, weekday, hour);
    await recordUndo("마감 시간대 추가", [
      { op: "delete", table: "closed_slots", id: slot.id },
    ]);
    return NextResponse.json({ slot }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "마감 시간대 추가 중 오류가 발생했습니다.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
