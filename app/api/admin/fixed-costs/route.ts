import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isLedgerAuthed } from "@/lib/auth";
import { createFixedCost, listFixedCosts } from "@/lib/fixed-costs";
import { recordUndo } from "@/lib/undo";

async function requireLedgerAuth() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isLedgerAuthed())) {
    return NextResponse.json({ error: "가계부 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  return null;
}

export async function GET() {
  const authError = await requireLedgerAuth();
  if (authError) return authError;
  const fixedCosts = await listFixedCosts();
  return NextResponse.json({ fixedCosts });
}

export async function POST(req: NextRequest) {
  const authError = await requireLedgerAuth();
  if (authError) return authError;

  const body = (await req.json().catch(() => null)) as { name?: unknown; amount?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const amount = Number(body?.amount);
  if (!name) {
    return NextResponse.json({ error: "이름을 입력해주세요." }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return NextResponse.json({ error: "금액을 입력해주세요." }, { status: 400 });
  }

  const fixedCost = await createFixedCost(name, Math.round(amount));
  await recordUndo(`"${name}" 고정비 추가`, [
    { op: "delete", table: "fixed_costs", id: fixedCost.id },
  ]);
  return NextResponse.json({ fixedCost }, { status: 201 });
}
