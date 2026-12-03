import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { sanitizeProfile } from "@/lib/diet/profile";
import { createDietClient } from "@/lib/diet/store";

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const profile = sanitizeProfile(await req.json().catch(() => null));
  if (!profile) {
    return NextResponse.json({ error: "회원 이름을 입력해주세요." }, { status: 400 });
  }
  const client = await createDietClient(profile);
  return NextResponse.json({ client }, { status: 201 });
}
