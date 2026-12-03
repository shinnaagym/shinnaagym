import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { generatePlan } from "@/lib/diet/planner";
import { createDietPlan, getDietClient } from "@/lib/diet/store";

// 저장할 식단은 클라이언트가 보낸 JSON을 그대로 믿지 않고, 저장된 회원 정보와
// 미리보기에 쓴 시드로 서버에서 다시 생성한다(같은 시드 → 같은 식단).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const body = (await req.json().catch(() => null)) as { seed?: unknown; note?: unknown } | null;
  const seed = Number(body?.seed);
  if (!Number.isInteger(seed) || seed < 0) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const client = await getDietClient(id);
  if (!client) return NextResponse.json({ error: "회원을 찾을 수 없습니다." }, { status: 404 });
  const note = typeof body?.note === "string" ? body.note.slice(0, 500).trim() : "";
  const saved = await createDietPlan(id, generatePlan(client.profile, seed), note);
  return NextResponse.json({ plan: saved }, { status: 201 });
}
