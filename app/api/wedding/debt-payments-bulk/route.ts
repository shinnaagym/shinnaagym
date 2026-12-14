import { NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { isMonthKey, monthlyDates } from "@/lib/wedding/dates";
import { addDebtPayments } from "@/lib/wedding/store";

/** 지난 상환을 한 번에: { debtId, startMonth, endMonth, day, amount, memo? } → 매달 하나씩 입금 기록. */
export async function POST(req: Request) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const b = await readBody(req);
  const debtId = Number(b.debtId);
  const day = Number(b.day);
  const amount = Math.round(Number(b.amount));
  if (!Number.isInteger(debtId) || debtId <= 0) return fail("잘못된 요청입니다.");
  if (!isMonthKey(b.startMonth) || !isMonthKey(b.endMonth) || b.endMonth < b.startMonth) return fail("기간을 확인해주세요.");
  if (!Number.isInteger(day) || day < 1 || day > 31) return fail("날짜(며칠)를 확인해주세요.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) return fail("금액을 확인해주세요.");
  const dates = monthlyDates(b.startMonth, b.endMonth, day);
  if (dates.length > 240) return fail("한 번에 20년(240개월)까지 넣을 수 있어요.");
  const memo = typeof b.memo === "string" ? b.memo.trim().slice(0, 300) : "";
  const added = await addDebtPayments(debtId, dates, amount, memo);
  if (added === 0) return fail("갚을 돈 항목을 찾을 수 없어요.", 404);
  return NextResponse.json({ added }, { status: 201 });
}
