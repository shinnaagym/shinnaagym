import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import {
  deleteMeasurementReminder,
  getMeasurementReminderById,
  updateMeasurementReminder,
} from "@/lib/measurement-reminders";
import { recordUndo } from "@/lib/undo";
import type { MeasurementCadenceType } from "@/lib/db";

const VALID_CADENCE_TYPES: MeasurementCadenceType[] = ["session", "week", "month"];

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

  const before = await getMeasurementReminderById(idNum);
  if (!before) {
    return NextResponse.json({ error: "알림을 찾을 수 없습니다." }, { status: 404 });
  }
  const reminder = await updateMeasurementReminder(idNum, { cadenceType, intervalCount, message });
  await recordUndo("측정 알림 수정", [
    {
      op: "update",
      table: "member_measurement_reminders",
      id: idNum,
      data: {
        cadence_type: before.cadence_type,
        interval_count: before.interval_count,
        message: before.message,
      },
    },
  ]);

  return NextResponse.json({ reminder });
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
  const deleted = await deleteMeasurementReminder(idNum);
  if (!deleted) {
    return NextResponse.json({ error: "알림을 찾을 수 없습니다." }, { status: 404 });
  }
  await recordUndo("측정 알림 삭제", [
    { op: "insert", table: "member_measurement_reminders", data: deleted },
  ]);
  return NextResponse.json({ ok: true });
}
