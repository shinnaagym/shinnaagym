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
  const body = (await req.json().catch(() => null)) as { seed?: unknown; note?: unknown; days?: unknown } | null;
  const seed = Number(body?.seed);
  if (!Number.isInteger(seed) || seed < 0) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const client = await getDietClient(id);
  if (!client) return NextResponse.json({ error: "회원을 찾을 수 없습니다." }, { status: 404 });
  const note = typeof body?.note === "string" ? body.note.slice(0, 500).trim() : "";
  const plan = generatePlan(client.profile, seed);
  // 고른 일차만 남기고 1일차부터 다시 번호를 매긴다(회원님께 드릴 때 "1·2일차"로 보이게).
  const wanted = Array.isArray(body?.days)
    ? [...new Set(body.days.filter((d): d is number => Number.isInteger(d)))]
    : plan.days.map((d) => d.day);
  const days = plan.days.filter((d) => wanted.includes(d.day)).map((d, i) => ({ ...d, day: i + 1 }));
  if (days.length === 0) {
    return NextResponse.json({ error: "저장할 일차를 하나 이상 골라주세요." }, { status: 400 });
  }
  const saved = await createDietPlan(id, { ...plan, days }, note);
  return NextResponse.json({ plan: saved }, { status: 201 });
}
