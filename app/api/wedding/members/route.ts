import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { removeMember, updateMemberProfile } from "@/lib/wedding/store";

/** 내 정보(이름·색·비밀번호) 수정 */
export async function PUT(req: NextRequest) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const b = await readBody(req);
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (b.name !== undefined && (name.length < 1 || name.length > 20)) return fail("이름을 1~20자로 입력해주세요.");
  const color = typeof b.color === "string" && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : undefined;
  const password = typeof b.password === "string" && b.password ? b.password : undefined;
  if (password && password.length < 4) return fail("비밀번호는 4자 이상으로 정해주세요.");
  const res = await updateMemberProfile(me.id, { name: name || undefined, color, password });
  if (res === "duplicate") return fail("이미 같은 이름의 구성원이 있어요.", 409);
  return NextResponse.json({ ok: true });
}

/** 구성원 내보내기 — 처음 개설한 사람만 */
export async function DELETE(req: NextRequest) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  if (!me.isOwner) return fail("처음 개설한 사람만 내보낼 수 있어요.", 403);
  const id = Number((await readBody(req)).id);
  if (!Number.isInteger(id) || id === me.id) return fail("잘못된 요청입니다.");
  await removeMember(id);
  return NextResponse.json({ ok: true });
}
