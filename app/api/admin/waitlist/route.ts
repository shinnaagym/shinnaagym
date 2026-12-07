import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { findOrCreateMemberByPhone, getMemberById, getMemberByPhone, updateMember } from "@/lib/schedule";
import { recordUndo } from "@/lib/undo";

/**
 * 자리가 없어 아직 등록(결제)하지 못한 사람을 이름+연락처만으로 대기자
 * 명단에 바로 추가한다. 같은 연락처의 회원이 이미 있으면(상담자/기존 회원)
 * 새로 만들지 않고 그 회원에 is_waitlisted만 켠다 — 상담자 등록(consultees)과
 * 같은 find-or-create 패턴.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as
    | { name?: unknown; phone?: unknown; availableTimes?: unknown }
    | null;

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "이름을 입력해주세요." }, { status: 400 });
  }
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  if (!phone) {
    return NextResponse.json({ error: "연락처를 입력해주세요." }, { status: 400 });
  }
  const availableTimes = typeof body?.availableTimes === "string" ? body.availableTimes.trim() : "";

  const existing = await getMemberByPhone(phone);
  const member = await findOrCreateMemberByPhone({
    name,
    phone,
    coachId: null,
    notes: existing ? undefined : "대기자 명단에 빠른 추가로 등록됨",
  });

  await updateMember(member.id, { isWaitlisted: true, availableTimes });

  if (!existing) {
    await recordUndo(`${name} 대기자 명단 추가`, [{ op: "delete", table: "members", id: member.id }]);
  } else {
    await recordUndo(`${name} 대기자 명단 추가`, [
      {
        op: "update",
        table: "members",
        id: member.id,
        data: { is_waitlisted: existing.is_waitlisted, available_times: existing.available_times },
      },
    ]);
  }

  return NextResponse.json({ member: await getMemberById(member.id) }, { status: 201 });
}
