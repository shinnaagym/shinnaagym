import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isLedgerAuthed } from "@/lib/auth";
import { getYearlyLedgerSummary } from "@/lib/reserves";

/** "한 해 가계부" 연간 보기 조회. */
export async function GET(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isLedgerAuthed())) {
    return NextResponse.json({ error: "가계부 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  const year = req.nextUrl.searchParams.get("year") ?? "";
  if (!/^\d{4}$/.test(year)) {
    return NextResponse.json({ error: "잘못된 연도 형식입니다." }, { status: 400 });
  }
  const summary = await getYearlyLedgerSummary(year);
  return NextResponse.json({ summary });
}
