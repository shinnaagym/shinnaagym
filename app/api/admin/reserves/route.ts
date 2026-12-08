import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isLedgerAuthed } from "@/lib/auth";
import { isValidMonthKey } from "@/lib/date";
import {
  computeExpectedOwnerProfit,
  getMonthlyDeposits,
  getReserveBalances,
  listReserveTransactions,
  runMonthlySettlement,
} from "@/lib/reserves";

async function requireLedgerAuth() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isLedgerAuthed())) {
    return NextResponse.json({ error: "가계부 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  return null;
}

/** 저수지 대시보드 조회 — 예전에는 "정산" 버튼을 눌러야만 그 달 적립 내역이
    기록됐지만, 이제는 조회할 때마다 runMonthlySettlement을 먼저 실행해
    (멱등이라 몇 번을 다시 실행해도 안전) 항상 최신 매출·지출·급여 기준으로
    저수지별 누적 잔액·이번 달 적립액·최근 거래 내역을 맞춰둔 뒤 돌려준다. */
export async function GET(req: NextRequest) {
  const authError = await requireLedgerAuth();
  if (authError) return authError;

  const month = req.nextUrl.searchParams.get("month") ?? "";
  if (!isValidMonthKey(month)) {
    return NextResponse.json({ error: "잘못된 월 형식입니다." }, { status: 400 });
  }

  await runMonthlySettlement(month);

  const [balances, monthlyDeposits, transactions, ownerProfitEstimate] = await Promise.all([
    getReserveBalances(),
    getMonthlyDeposits(month),
    listReserveTransactions(),
    computeExpectedOwnerProfit(month),
  ]);
  return NextResponse.json({
    balances,
    monthlyDeposits,
    transactions,
    ownerProfitEstimate,
  });
}
