import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { createInvite, deleteInvite, listMembers } from "@/lib/wedding/store";

/** body.memberId가 있으면 그 사람으로 바로 들어오는 로그인 링크(본인 것 또는 개설자만). */
export async function POST(req: NextRequest) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const raw = (await readBody(req)).memberId;
  let memberId: number | null = null;
  if (raw !== undefined && raw !== null) {
    memberId = Number(raw);
    if (memberId !== me.id && !me.isOwner) return fail("내 로그인 링크만 만들 수 있어요.", 403);
    if (!(await listMembers()).some((m) => m.id === memberId)) return fail("없는 구성원이에요.", 404);
  }
  const token = await createInvite(me.id, memberId);
  return NextResponse.json({ token }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const { token } = await readBody(req);
  if (typeof token === "string") await deleteInvite(token);
  return NextResponse.json({ ok: true });
}
