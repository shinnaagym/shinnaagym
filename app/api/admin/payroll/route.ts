import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed, isPayrollAuthed } from "@/lib/auth";
import { isValidDateKey, isValidMonthKey } from "@/lib/date";
import {
  getInsuranceRates,
  getPriorSeveranceAccrualTotal,
  listPayrollRecords,
  savePayrollRecord,
  type ReferralEntry,
} from "@/lib/payroll";
import {
  calculatePayroll,
  computeReferralAmountTotal,
  type AllocationOrder,
  type SessionRecord,
} from "@/lib/payroll/calculate";
import type { EmploymentType } from "@/lib/db";

/** 시간외수당 계산용 세션 전체 목록. 형식이 안 맞는 값이 섞여 있으면 통째로
    무시해(undefined 반환), calculatePayroll이 (길이가 전체 수업 횟수와 안
    맞으니) 시간외수당을 0으로 안전하게 처리하도록 한다. */
function parseSessions(value: unknown): SessionRecord[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const sessions: SessionRecord[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return undefined;
    const o = item as Record<string, unknown>;
    if (o.ptType !== "1:1" && o.ptType !== "2:1") return undefined;
    if (typeof o.date !== "string" || !isValidDateKey(o.date)) return undefined;
    if (typeof o.hour !== "number" || !Number.isInteger(o.hour)) return undefined;
    if (typeof o.isOvertimeHour !== "boolean") return undefined;
    sessions.push({ ptType: o.ptType, date: o.date, hour: o.hour, isOvertimeHour: o.isOvertimeHour });
  }
  return sessions;
}

function parseReferralEntries(value: unknown): ReferralEntry[] | null {
  if (!Array.isArray(value)) return null;
  const entries: ReferralEntry[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const note = (item as Record<string, unknown>).note;
    const amount = (item as Record<string, unknown>).amount;
    if (typeof note !== "string") return null;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) return null;
    entries.push({ note: note.trim(), amount });
  }
  return entries;
}

const VALID_EMPLOYMENT_TYPES: EmploymentType[] = ["regular", "freelancer", "team_lead", "owner"];
const VALID_ALLOCATION_ORDERS: AllocationOrder[] = [
  "proportional",
  "1on1-first",
  "2on1-first",
];

async function requirePayrollAccess() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  if (!(await isPayrollAuthed())) {
    return NextResponse.json({ error: "급여 계산 비밀번호 확인이 필요합니다." }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = await requirePayrollAccess();
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const yearMonth = searchParams.get("yearMonth") ?? undefined;
  const coachIdParam = searchParams.get("coachId");
  const coachId = coachIdParam ? Number(coachIdParam) : undefined;
  if (yearMonth && !isValidMonthKey(yearMonth)) {
    return NextResponse.json({ error: "잘못된 정산월입니다." }, { status: 400 });
  }
  if (coachIdParam && !Number.isInteger(coachId)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const records = await listPayrollRecords({ yearMonth, coachId });
  return NextResponse.json({ records });
}

export async function POST(req: NextRequest) {
  const denied = await requirePayrollAccess();
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as
    | {
        coachId?: unknown;
        employeeName?: unknown;
        yearMonth?: unknown;
        employmentType?: unknown;
        hiredAt?: unknown;
        isTeamLead?: unknown;
        sessionCount1on1?: unknown;
        sessionCount2on1?: unknown;
        sessionDates1on1?: unknown;
        sessions?: unknown;
        referralEntries?: unknown;
        allocationOrder?: unknown;
        declaredMonthlyCompensation?: unknown;
        mandatorySessionsOverride?: unknown;
        withholdingIncomeTax?: unknown;
      }
    | null;

  const employeeName = typeof body?.employeeName === "string" ? body.employeeName.trim() : "";
  const yearMonth = typeof body?.yearMonth === "string" ? body.yearMonth : "";
  const employmentType =
    typeof body?.employmentType === "string" &&
    VALID_EMPLOYMENT_TYPES.includes(body.employmentType as EmploymentType)
      ? (body.employmentType as EmploymentType)
      : null;
  const hiredAt = typeof body?.hiredAt === "string" ? body.hiredAt : "";
  const isTeamLead = body?.isTeamLead === true;
  const sessionCount1on1 =
    typeof body?.sessionCount1on1 === "number" && Number.isFinite(body.sessionCount1on1)
      ? body.sessionCount1on1
      : NaN;
  const sessionCount2on1 =
    typeof body?.sessionCount2on1 === "number" && Number.isFinite(body.sessionCount2on1)
      ? body.sessionCount2on1
      : NaN;
  // 세션 날짜 단위 근속 구간 정밀 계산용(입사 기념일이 정산월 중간에 있을
  // 때). 형식이 안 맞는 값이 섞여 있으면 통째로 무시해, calculatePayroll이
  // (길이가 sessionCount1on1과 안 맞으니) 기존 방식으로 안전하게 돌아가게 한다.
  const sessionDates1on1 =
    Array.isArray(body?.sessionDates1on1) &&
    body.sessionDates1on1.every((d) => typeof d === "string" && isValidDateKey(d))
      ? (body.sessionDates1on1 as string[])
      : undefined;
  const sessions = parseSessions(body?.sessions);
  const referralEntries =
    body?.referralEntries === undefined ? [] : parseReferralEntries(body.referralEntries);
  // 화면 표시·이력 보관용 결제금액 합계이자, 인센티브(5%) 계산의 산정 기준 금액.
  const referralPaymentAmount = computeReferralAmountTotal(referralEntries ?? []);
  const allocationOrder =
    typeof body?.allocationOrder === "string" &&
    VALID_ALLOCATION_ORDERS.includes(body.allocationOrder as AllocationOrder)
      ? (body.allocationOrder as AllocationOrder)
      : undefined;
  const coachId =
    typeof body?.coachId === "number" && Number.isInteger(body.coachId) ? body.coachId : null;
  const declaredMonthlyCompensation =
    typeof body?.declaredMonthlyCompensation === "number" &&
    Number.isFinite(body.declaredMonthlyCompensation) &&
    body.declaredMonthlyCompensation > 0
      ? body.declaredMonthlyCompensation
      : null;
  const withholdingIncomeTax =
    typeof body?.withholdingIncomeTax === "number" &&
    Number.isFinite(body.withholdingIncomeTax) &&
    body.withholdingIncomeTax > 0
      ? body.withholdingIncomeTax
      : undefined;
  const mandatorySessionsOverride =
    typeof body?.mandatorySessionsOverride === "number" &&
    Number.isInteger(body.mandatorySessionsOverride) &&
    body.mandatorySessionsOverride > 0
      ? body.mandatorySessionsOverride
      : null;

  if (
    !employeeName ||
    !isValidMonthKey(yearMonth) ||
    !employmentType ||
    Number.isNaN(sessionCount1on1) ||
    Number.isNaN(sessionCount2on1) ||
    sessionCount1on1 < 0 ||
    sessionCount2on1 < 0 ||
    referralEntries === null
  ) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  // 클라이언트가 보낸 결과 숫자는 신뢰하지 않고, 서버에서 동일한 순수 함수로
  // 다시 계산해 저장한다(화면 표시용 미리보기와 저장값이 항상 같은 로직을 타게 함).
  // 4대보험 요율도 클라이언트 값을 믿지 않고 저장된 설정(없으면 기본값)을 서버에서
  // 직접 불러와 쓴다. 퇴직연금 누적 적립액도 마찬가지로, 클라이언트가 계산한
  // 값이 아니라 이 코치의 실제 저장된 과거 달 적립액 합계를 서버에서 직접 조회한다.
  const insuranceRates = await getInsuranceRates();
  const priorSeveranceAccrualTotal =
    coachId !== null ? await getPriorSeveranceAccrualTotal(coachId, yearMonth) : null;
  const result = calculatePayroll({
    employmentType,
    hiredAt,
    yearMonth,
    isTeamLead,
    sessionCount1on1,
    sessionCount2on1,
    sessionDates1on1,
    sessions,
    referralSupplyAmount: referralPaymentAmount,
    allocationOrder,
    insuranceRates,
    priorSeveranceAccrualTotal,
    declaredMonthlyCompensation,
    mandatorySessionsOverride,
    withholdingIncomeTax,
  });

  const record = await savePayrollRecord({
    coachId,
    employeeName,
    yearMonth,
    employmentType,
    hiredAt,
    isTeamLead,
    sessionCount1on1,
    sessionCount2on1,
    referralPaymentAmount,
    referralEntries,
    result,
  });

  return NextResponse.json({ record });
}
