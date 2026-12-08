import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isLedgerAuthed } from "@/lib/auth";
import { deleteExpense, updateExpense } from "@/lib/expenses";
import { skipFixedCostForMonth } from "@/lib/fixed-costs";
import { query, type ExpenseRow } from "@/lib/db";
import { recordUndo, type UndoOp } from "@/lib/undo";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isLedgerAuthed())) {
    return NextResponse.json({ error: "가계부 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const body = (await req.json().catch(() => null)) as
    | { item?: unknown; amount?: unknown; quantity?: unknown; note?: unknown }
    | null;
  const item = typeof body?.item === "string" ? body.item.trim() : undefined;
  const amount =
    typeof body?.amount === "number" && Number.isFinite(body.amount) && body.amount >= 0
      ? Math.round(body.amount)
      : undefined;
  const quantity =
    typeof body?.quantity === "number" && Number.isInteger(body.quantity) && body.quantity >= 1
      ? body.quantity
      : undefined;
  const note = typeof body?.note === "string" ? body.note.trim() : undefined;
  if (item === "") {
    return NextResponse.json({ error: "지출 내역을 입력해주세요." }, { status: 400 });
  }

  const before = (await query<ExpenseRow>(`SELECT * FROM expenses WHERE id = $1`, [idNum])).rows[0];
  if (!before) {
    return NextResponse.json({ error: "존재하지 않는 항목입니다." }, { status: 404 });
  }

  const expense = await updateExpense(idNum, { item, amount, quantity, note });

  const prevValues: Record<string, unknown> = {};
  if (item !== undefined) prevValues.item = before.item;
  if (amount !== undefined) prevValues.amount = before.amount;
  if (quantity !== undefined) prevValues.quantity = before.quantity;
  if (note !== undefined) prevValues.note = before.note;
  if (Object.keys(prevValues).length > 0) {
    await recordUndo(`"${before.item}" 지출 수정`, [
      { op: "update", table: "expenses", id: idNum, data: prevValues },
    ]);
  }

  return NextResponse.json({ expense });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isLedgerAuthed())) {
    return NextResponse.json({ error: "가계부 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const before = (await query<ExpenseRow>(`SELECT * FROM expenses WHERE id = $1`, [idNum]))
    .rows[0];
  const deleted = await deleteExpense(idNum);
  if (!deleted) {
    return NextResponse.json({ error: "존재하지 않는 항목입니다." }, { status: 404 });
  }
  if (before) {
    const ops: UndoOp[] = [{ op: "insert", table: "expenses", data: before }];
    // 고정비가 자동으로 만든 지출을 지운 거라면, 이번 달엔 다시 안 생기도록
    // 기록해둔다 — 되돌리기(undo)하면 그 기록도 같이 지워서 자연스럽게 복원.
    if (before.fixed_cost_id != null) {
      const skip = await skipFixedCostForMonth(before.fixed_cost_id, before.year_month);
      ops.push({ op: "delete", table: "fixed_cost_skips", id: skip.id });
    }
    await recordUndo(`"${before.item}" 지출 삭제`, ops);
  }
  return NextResponse.json({ ok: true });
}
