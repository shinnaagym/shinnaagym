import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import { addMonths, isMonthKey } from "@/lib/wedding/dates";
import { copyIncomesFromPrevMonth, copySavingsFromPrevMonth } from "@/lib/wedding/store";

export async function POST(req: NextRequest) {
  if (!(await apiMember())) return UNAUTHORIZED();
  const { month, what } = await readBody(req);
  if (!isMonthKey(month)) return fail("월을 확인해주세요.");
  const copy = what === "savings" ? copySavingsFromPrevMonth : copyIncomesFromPrevMonth;
  const copied = await copy(addMonths(month, -1), month);
  return NextResponse.json({ copied });
}
