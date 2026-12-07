import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { removeClosedSlot } from "@/lib/schedule";
import { query } from "@/lib/db";
import { recordUndo } from "@/lib/undo";
import type { ClosedSlotRow } from "@/lib/db";

export async function DELETE(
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
  const before = (await query<ClosedSlotRow>(`SELECT * FROM closed_slots WHERE id = $1`, [idNum])).rows[0];
  await removeClosedSlot(idNum);
  if (before) {
    await recordUndo("마감 시간대 해제", [{ op: "insert", table: "closed_slots", data: before }]);
  }
  return NextResponse.json({ ok: true });
}
