import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail } from "@/lib/wedding/api";
import { listFixedCosts, yearTotals } from "@/lib/wedding/store";
import { todayKST } from "@/lib/wedding/dates";
import { buildYear } from "@/lib/wedding/summary";

/** 연간 보기: 둘 합산 월별 수입·고정비·지출·투자·적금 */
export async function GET(req: NextRequest) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const y = req.nextUrl.searchParams.get("y") ?? "";
  if (!/^\d{4}$/.test(y)) return fail("연도를 확인해주세요.");
  const [rows, fixed] = await Promise.all([yearTotals(y), listFixedCosts()]);
  return NextResponse.json(buildYear(rows, fixed, todayKST().slice(0, 7)));
}
