import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isLedgerAuthed } from "@/lib/auth";
import { updateFixedCost, deleteFixedCost } from "@/lib/fixed-costs";
import { query, type FixedCostRow } from "@/lib/db";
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

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = await requireLedgerAuth();
  if (authError) return authError;

  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const body = (await req.json().catch(() => null)) as
    | { name?: unknown; amount?: unknown; active?: unknown }
    | null;
  const name = typeof body?.name === "string" ? body.name.trim() : undefined;
  const amount =
    typeof body?.amount === "number" && Number.isFinite(body.amount) && body.amount >= 0
      ? Math.round(body.amount)
      : undefined;
  const active = typeof body?.active === "boolean" ? body.active : undefined;

  const before = (await query<FixedCostRow>(`SELECT * FROM fixed_costs WHERE id = $1`, [idNum]))
    .rows[0];
  if (!before) {
    return NextResponse.json({ error: "고정비를 찾을 수 없습니다." }, { status: 404 });
  }

  const fixedCost = await updateFixedCost(idNum, { name, amount, active });
  await recordUndo(`"${before.name}" 고정비 수정`, [
    {
      op: "update",
      table: "fixed_costs",
      id: idNum,
      data: { name: before.name, amount: before.amount, active: before.active },
    },
  ]);
  return NextResponse.json({ fixedCost });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = await requireLedgerAuth();
  if (authError) return authError;

  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const before = (await query<FixedCostRow>(`SELECT * FROM fixed_costs WHERE id = $1`, [idNum]))
    .rows[0];
  if (!before) {
    return NextResponse.json({ error: "고정비를 찾을 수 없습니다." }, { status: 404 });
  }
  await deleteFixedCost(idNum);
  await recordUndo(`"${before.name}" 고정비 삭제`, [
    { op: "insert", table: "fixed_costs", data: before },
  ]);
  return NextResponse.json({ ok: true });
}
