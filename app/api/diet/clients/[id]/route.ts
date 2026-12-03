import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { sanitizeProfile } from "@/lib/diet/profile";
import { deleteDietClient, updateDietClient } from "@/lib/diet/store";

type Ctx = { params: Promise<{ id: string }> };

async function parseId(ctx: Ctx): Promise<number | null> {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const id = await parseId(ctx);
  if (!id) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  const profile = sanitizeProfile(await req.json().catch(() => null));
  if (!profile) {
    return NextResponse.json({ error: "회원 이름을 입력해주세요." }, { status: 400 });
  }
  const client = await updateDietClient(id, profile);
  if (!client) return NextResponse.json({ error: "회원을 찾을 수 없습니다." }, { status: 404 });
  return NextResponse.json({ client });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const id = await parseId(ctx);
  if (!id) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  await deleteDietClient(id);
  return NextResponse.json({ ok: true });
}
