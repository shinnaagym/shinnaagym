import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isPayrollAuthed } from "@/lib/auth";
import { deletePayrollRecord, updatePayrollRecordResult, type PayrollResultEditInput } from "@/lib/payroll";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isPayrollAuthed())) {
    return NextResponse.json({ error: "급여 계산 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  await deletePayrollRecord(idNum);
  return NextResponse.json({ ok: true });
}

function parseAmount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function parseNullableAmount(value: unknown): number | null | undefined {
  if (value === null) return null;
  return parseAmount(value) ?? undefined;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isPayrollAuthed())) {
    return NextResponse.json({ error: "급여 계산 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const amountFields = [
    "baseSalary",
    "mealAllowance",
    "lessonFee1on1",
    "lessonFee2on1",
    "teamLeadAllowance",
    "referralIncentive",
    "overtimeFeeAmount",
    "insuranceBaseAmount",
    "nationalPension",
    "healthInsurance",
    "longTermCare",
    "employmentInsurance",
    "incomeTax",
    "freelancerWithholding",
  ] as const;
  const parsed: Partial<Record<(typeof amountFields)[number], number>> = {};
  for (const field of amountFields) {
    const value = parseAmount(body[field]);
    if (value === null) {
      return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
    }
    parsed[field] = value;
  }
  const severanceMonthlyAccrual = parseNullableAmount(body.severanceMonthlyAccrual);
  const severanceEstimate = parseNullableAmount(body.severanceEstimate);
  if (severanceMonthlyAccrual === undefined || severanceEstimate === undefined) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const edit: PayrollResultEditInput = {
    baseSalary: parsed.baseSalary!,
    mealAllowance: parsed.mealAllowance!,
    lessonFee1on1: parsed.lessonFee1on1!,
    lessonFee2on1: parsed.lessonFee2on1!,
    teamLeadAllowance: parsed.teamLeadAllowance!,
    referralIncentive: parsed.referralIncentive!,
    overtimeFeeAmount: parsed.overtimeFeeAmount!,
    insuranceBaseAmount: parsed.insuranceBaseAmount!,
    nationalPension: parsed.nationalPension!,
    healthInsurance: parsed.healthInsurance!,
    longTermCare: parsed.longTermCare!,
    employmentInsurance: parsed.employmentInsurance!,
    incomeTax: parsed.incomeTax!,
    freelancerWithholding: parsed.freelancerWithholding!,
    severanceMonthlyAccrual,
    severanceEstimate,
  };

  const record = await updatePayrollRecordResult(idNum, edit);
  if (!record) {
    return NextResponse.json({ error: "급여 이력을 찾을 수 없어요." }, { status: 404 });
  }
  return NextResponse.json({ record });
}
