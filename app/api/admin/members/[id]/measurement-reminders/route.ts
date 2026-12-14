import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { createMeasurementReminder, listMeasurementReminders } from "@/lib/measurement-reminders";
import { recordUndo } from "@/lib/undo";
import type { MeasurementCadenceType } from "@/lib/db";

const VALID_CADENCE_TYPES: MeasurementCadenceType[] = ["session", "week", "month"];

export async function GET(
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
  const reminders = await listMeasurementReminders(idNum);
  return NextResponse.json({ reminders });
}

export async function POST(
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
    | { cadenceType?: unknown; intervalCount?: unknown; message?: unknown }
    | null;
  const cadenceType =
    typeof body?.cadenceType === "string" &&
    VALID_CADENCE_TYPES.includes(body.cadenceType as MeasurementCadenceType)
      ? (body.cadenceType as MeasurementCadenceType)
      : null;
  const intervalCount =
    typeof body?.intervalCount === "number" && Number.isInteger(body.intervalCount) && body.intervalCount > 0
      ? body.intervalCount
      : null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!cadenceType || !intervalCount || !message) {
    return NextResponse.json({ error: "주기·문구를 모두 입력해주세요." }, { status: 400 });
  }

  const reminder = await createMeasurementReminder(idNum, { cadenceType, intervalCount, message });
  await recordUndo("측정 알림 추가", [
    { op: "delete", table: "member_measurement_reminders", id: reminder.id },
  ]);

  return NextResponse.json({ reminder }, { status: 201 });
}
