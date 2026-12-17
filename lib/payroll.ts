import { query } from "./db";
import type { CoachReferralEntryRow, EmploymentType, InsuranceSettingsRow, PayrollRecordRow } from "./db";
import type { PayrollResult, ReferralEntry, SessionRecord } from "./payroll/calculate";
import { DEFAULT_INSURANCE_RATES, type InsuranceRates } from "./payroll/config";
import { koreaTodayKey } from "./date";
import {
  getCoachWorkingHours,
  getDutyOverridesForMonth,
  listHolidays,
  type CoachWorkingHours,
} from "./schedule";

export type { ReferralEntry } from "./payroll/calculate";
export type { InsuranceRates } from "./payroll/config";

/** coach_leaves.leave_type 중, 그 날 수업을 하면 시간외수당 대상이 되는 유형
    (lib/constants.ts의 LEAVE_TYPE_OPTIONS와 값이 같아야 한다). 하루 전체
    휴무가 아니라 몇 시간만 조정하는 단축근무(shortened)는 포함하지 않는다. */
const OVERTIME_LEAVE_TYPES = ["day_off", "extended", "birthday", "sick"];

export interface CoachMonthSessionCounts {
  sessionCount1on1: number;
  sessionCount2on1: number;
  /** 이번 정산월에 진행한 1:1 수업의 실제 날짜(YYYY-MM-DD) 목록. 입사
      기념일이 정산월 중간에 있어도 세션 날짜 단위로 정확한 단가를 적용할
      수 있도록 calculatePayroll에 그대로 넘겨준다(lib/payroll/calculate.ts
      참고). 2:1은 근속과 무관한 고정 단가라 날짜 목록이 필요 없다. */
  sessionDates1on1: string[];
  /** 이번 정산월에 진행한 1:1+2:1 수업 전체(시간외 여부 포함) 목록. 시간외수당
      계산에 그대로 넘겨준다(lib/payroll/calculate.ts의 calculatePayroll 참고). */
  sessions: SessionRecord[];
}

/** "YYYY-MM-DD"의 요일(0=일 ... 6=토)을 반환한다. */
function weekdayOfDateKey(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 평일(토요일·공휴일이 아닌 날)에, 그 수업 시각이 코치의 등록된 근무시간
    (오전조/오후조) 밖이면 true. 코치가 coach_working_hours에 행이 없으면
    (근무시간 제한 없음) 항상 false — "시간외" 개념 자체가 없는 코치다.
    일요일은 스튜디오가 쉬는 날이라 세션이 생길 일이 없지만, 혹시 있더라도
    등록된 근무시간이 없어 안전하게 false로 처리한다. */
function isOutsideWeekdayWorkingHours(
  dateKey: string,
  hour: number,
  hours: CoachWorkingHours | undefined,
): boolean {
  if (!hours) return false;
  const weekday = weekdayOfDateKey(dateKey);
  if (weekday === 0) return false;
  const weekdayIndex = weekday - 1; // 1(월)~5(금) -> 0~4
  return hour < hours.weekdayStarts[weekdayIndex] || hour >= hours.weekdayEnds[weekdayIndex];
}

/** 코치 한 명의 특정 정산월(1:1/2:1) 진행 수업 횟수와 1:1 수업의 실제
    날짜 목록. 노쇼도 포함(취소만 제외). 아직 지나지 않은(오늘 이후)
    예약은 진행한 수업이 아니므로 제외한다 — 이번 달 정산을 월 중간에
    계산해도 미래 예약분까지 급여에 잡히지 않게 한다. */
export async function getCoachSessionCountsForMonth(
  coachId: number,
  yearMonth: string,
): Promise<CoachMonthSessionCounts> {
  const [result, workingHoursByCoach, dutyOverridesByDate, allHolidays, leaveRows] =
    await Promise.all([
      query<{ pt_type: "1:1" | "2:1"; session_date: string; session_hour: number }>(
        // 체험 수업도 코치가 실제로 진행한 수업이므로 수업료 계산에 그대로
        // 포함한다(패키지 회차를 소진하지 않을 뿐, 급여 대상 수업인 건 같다).
        `SELECT pt_type, session_date, session_hour
         FROM class_sessions
         WHERE coach_id = $1
           AND entry_type IN ('session', 'trial')
           AND status <> 'cancelled'
           AND LEFT(session_date, 7) = $2
           AND session_date <= $3`,
        [coachId, yearMonth, koreaTodayKey()],
      ),
      getCoachWorkingHours(),
      getDutyOverridesForMonth(yearMonth),
      listHolidays(),
      query<{ leave_date: string }>(
        `SELECT leave_date FROM coach_leaves
         WHERE coach_id = $1 AND LEFT(leave_date, 7) = $2
           AND leave_type = ANY($3)`,
        [coachId, yearMonth, OVERTIME_LEAVE_TYPES],
      ),
    ]);
  const workingHours = workingHoursByCoach[coachId];
  const holidayDatesThisMonth = new Set(
    allHolidays.filter((h) => h.holiday_date.slice(0, 7) === yearMonth).map((h) => h.holiday_date),
  );
  // 휴무·연속휴가·생일휴가·병가로 기록된 날짜에 수업을 하면(승인된 휴무일에
  // 출근한 셈이라) 무조건 시간외수당 대상이다. 단축근무(shortened)는 하루 전체
  // 휴무가 아니라 몇 시간만 조정하는 거라 포함하지 않는다.
  const leaveDates = new Set(leaveRows.rows.map((r) => r.leave_date));

  /** 토요일이거나 등록된 공휴일이면 "당직제" 날짜 — 근무시간 범위 대신
      당직 배정 기준으로 시간외 여부를 가린다. */
  function isDutyDay(dateKey: string): boolean {
    return weekdayOfDateKey(dateKey) === 6 || holidayDatesThisMonth.has(dateKey);
  }

  /** 휴무·연속휴가·생일휴가·병가 중인 날 수업을 하면 다른 조건과 상관없이
      무조건 시간외로 본다. 그 외엔 토요일/공휴일은 당직 배정 기준, 그 외
      평일은 등록된 근무시간(오전조/오후조) 기준으로 시간외 여부를 가린다.
      당직일에 이 코치가 그날 공식 당직자로 배정돼 있으면, 이번 달 몇 번째
      당직인지와 무관하게 시간외수당 대상이 아니다. 당직자가 아닌데(다른
      코치가 당직이거나 당직자가 아예 없을 때) 그 토요일/공휴일에 수업을
      하면 무조건 시간외로 본다 — 당직 로테이션 밖에서 한 수업이라 그
      자체가 추가 근무다. */
  function isOvertimeSession(dateKey: string, hour: number): boolean {
    if (leaveDates.has(dateKey)) return true;
    if (isDutyDay(dateKey)) {
      const assignedCoachId = dutyOverridesByDate[dateKey]?.coachId ?? null;
      return assignedCoachId !== coachId;
    }
    return isOutsideWeekdayWorkingHours(dateKey, hour, workingHours);
  }

  let sessionCount1on1 = 0;
  let sessionCount2on1 = 0;
  const sessionDates1on1: string[] = [];
  const sessions: SessionRecord[] = [];
  for (const row of result.rows) {
    if (row.pt_type === "1:1") {
      sessionCount1on1++;
      sessionDates1on1.push(row.session_date);
    } else if (row.pt_type === "2:1") {
      sessionCount2on1++;
    } else {
      continue;
    }
    sessions.push({
      ptType: row.pt_type,
      date: row.session_date,
      hour: row.session_hour,
      isOvertimeHour: isOvertimeSession(row.session_date, row.session_hour),
    });
  }
  return { sessionCount1on1, sessionCount2on1, sessionDates1on1, sessions };
}

export interface SavePayrollRecordInput {
  coachId: number | null;
  employeeName: string;
  yearMonth: string;
  employmentType: EmploymentType;
  hiredAt: string;
  isTeamLead: boolean;
  sessionCount1on1: number;
  sessionCount2on1: number;
  referralPaymentAmount: number;
  referralEntries: ReferralEntry[];
  result: PayrollResult;
}

/** coach_id가 있는(등록된 코치) 경우 같은 코치·같은 달 행이 이미 있으면 그
    행을 덮어쓰고(ON CONFLICT ... DO UPDATE — idx_payroll_records_coach_month_unique
    참고), coach_id가 없는(직접 입력) 경우는 매번 새 이력으로 남는다. 급여
    계산 화면의 자동 저장이 달마다 중복 행을 쌓지 않고, 코치를 눌러 그 달로
    돌아갈 때마다 같은 행을 계속 갱신할 수 있게 하기 위함.

    다만 그 행이 '월별 이력'에서 수동으로 금액을 고친 행(is_manually_edited)
    이면 자동 저장이 덮어쓰지 않는다(DO UPDATE ... WHERE 절) — 그 경우 UPDATE
    자체가 걸리지 않아 RETURNING이 빈 결과를 주므로, 그 행을 그대로 다시
    조회해 반환한다. */
export async function savePayrollRecord(
  input: SavePayrollRecordInput,
): Promise<PayrollRecordRow> {
  const result = await query<PayrollRecordRow>(
    `INSERT INTO payroll_records
       (coach_id, employee_name, year_month, employment_type, hired_at, is_team_lead,
        session_count_1on1, session_count_2on1, referral_payment_amount, referral_entries, result)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (coach_id, year_month) WHERE coach_id IS NOT NULL
     DO UPDATE SET
       employee_name = EXCLUDED.employee_name,
       employment_type = EXCLUDED.employment_type,
       hired_at = EXCLUDED.hired_at,
       is_team_lead = EXCLUDED.is_team_lead,
       session_count_1on1 = EXCLUDED.session_count_1on1,
       session_count_2on1 = EXCLUDED.session_count_2on1,
       referral_payment_amount = EXCLUDED.referral_payment_amount,
       referral_entries = EXCLUDED.referral_entries,
       result = EXCLUDED.result
     WHERE NOT payroll_records.is_manually_edited
     RETURNING *`,
    [
      input.coachId,
      input.employeeName,
      input.yearMonth,
      input.employmentType,
      input.hiredAt,
      input.isTeamLead,
      input.sessionCount1on1,
      input.sessionCount2on1,
      input.referralPaymentAmount,
      JSON.stringify(input.referralEntries),
      JSON.stringify(input.result),
    ],
  );
  if (result.rows[0]) return result.rows[0];
  // UPDATE가 is_manually_edited 때문에 막혀 아무 행도 반환되지 않은 경우 —
  // 그 행을 그대로 다시 읽어 반환한다(coachId가 있을 때만 이 분기를 탈 수
  // 있다: coach_id가 없으면애초에 ON CONFLICT 대상이 아니라 항상 새로 insert됨).
  const existing = await query<PayrollRecordRow>(
    `SELECT * FROM payroll_records WHERE coach_id = $1 AND year_month = $2`,
    [input.coachId, input.yearMonth],
  );
  return existing.rows[0];
}

export interface PayrollRecordFilter {
  yearMonth?: string;
  coachId?: number;
}

export async function listPayrollRecords(
  filter: PayrollRecordFilter = {},
): Promise<PayrollRecordRow[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filter.yearMonth) {
    params.push(filter.yearMonth);
    conditions.push(`year_month = $${params.length}`);
  }
  if (filter.coachId !== undefined) {
    params.push(filter.coachId);
    conditions.push(`coach_id = $${params.length}`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const result = await query<PayrollRecordRow>(
    `SELECT * FROM payroll_records ${where} ORDER BY created_at DESC LIMIT 200`,
    params,
  );
  return result.rows;
}

export async function deletePayrollRecord(id: number): Promise<void> {
  await query(`DELETE FROM payroll_records WHERE id = $1`, [id]);
}

/** 월별 이력에서 관리자가 직접 교정할 수 있게 열어주는 금액 항목들. 총지급액/
    공제합계/실지급액처럼 다른 항목들의 합으로 정해지는 값은 여기 없고,
    applyPayrollResultEdit가 이 입력값들로부터 다시 계산한다. */
export interface PayrollResultEditInput {
  baseSalary: number;
  mealAllowance: number;
  lessonFee1on1: number;
  lessonFee2on1: number;
  teamLeadAllowance: number;
  referralIncentive: number;
  overtimeFeeAmount: number;
  severanceMonthlyAccrual: number | null;
  severanceEstimate: number | null;
  insuranceBaseAmount: number;
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentInsurance: number;
  incomeTax: number;
  freelancerWithholding: number;
}

/** 저장된 급여명세서(PayrollResult)에 수동 교정값을 적용한다. 근속구간·세션
    횟수 같은 계산 전제는 건드리지 않고 그대로 유지하고, 금액 항목만 교체한
    뒤 총지급액(구성요소 합)·공제합계·실지급액만 그 교체된 값들로 다시
    계산한다 — 각 항목을 자유롭게 고쳐도 합계는 항상 정합성이 맞게. */
export function applyPayrollResultEdit(
  existing: PayrollResult,
  edit: PayrollResultEditInput,
): PayrollResult {
  const grossPay =
    edit.baseSalary +
    edit.mealAllowance +
    edit.lessonFee1on1 +
    edit.lessonFee2on1 +
    edit.teamLeadAllowance +
    edit.referralIncentive +
    edit.overtimeFeeAmount;
  const totalDeduction =
    edit.nationalPension +
    edit.healthInsurance +
    edit.longTermCare +
    edit.employmentInsurance +
    edit.incomeTax +
    edit.freelancerWithholding;
  return {
    ...existing,
    baseSalary: edit.baseSalary,
    mealAllowance: edit.mealAllowance,
    lessonFee1on1: edit.lessonFee1on1,
    lessonFee2on1: edit.lessonFee2on1,
    lessonFeeTotal: edit.lessonFee1on1 + edit.lessonFee2on1,
    teamLeadAllowance: edit.teamLeadAllowance,
    referralIncentive: edit.referralIncentive,
    overtimeFeeAmount: edit.overtimeFeeAmount,
    grossPay,
    taxableAmount: grossPay - edit.mealAllowance,
    netPay: grossPay - totalDeduction,
    severanceMonthlyAccrual: edit.severanceMonthlyAccrual,
    severanceEstimate: edit.severanceEstimate,
    insuranceBaseAmount: edit.insuranceBaseAmount,
    deductions: {
      nationalPension: edit.nationalPension,
      healthInsurance: edit.healthInsurance,
      longTermCare: edit.longTermCare,
      employmentInsurance: edit.employmentInsurance,
      incomeTax: edit.incomeTax,
      freelancerWithholding: edit.freelancerWithholding,
      totalDeduction,
    },
  };
}

/** id로 저장된 급여명세서를 찾아 수동 교정값을 적용하고 is_manually_edited를
    true로 표시해 저장한다 — 이후 급여 계산 화면의 자동 저장이 이 행을 다시
    덮어쓰지 않는다(savePayrollRecord 참고). */
export async function updatePayrollRecordResult(
  id: number,
  edit: PayrollResultEditInput,
): Promise<PayrollRecordRow | null> {
  const existing = await query<PayrollRecordRow>(`SELECT * FROM payroll_records WHERE id = $1`, [id]);
  const row = existing.rows[0];
  if (!row) return null;
  const updatedResult = applyPayrollResultEdit(row.result as PayrollResult, edit);
  const updated = await query<PayrollRecordRow>(
    `UPDATE payroll_records SET result = $1, is_manually_edited = true WHERE id = $2 RETURNING *`,
    [JSON.stringify(updatedResult), id],
  );
  return updated.rows[0] ?? null;
}

/** 이 코치의 beforeYearMonth 이전 달들에 실제로 저장된 급여명세서에서
    "이번 달 적립액"(severanceMonthlyAccrual)을 달마다 하나씩(같은 달에
    중복 저장돼 있으면 가장 최근 것만) 뽑아 합산한다 — 퇴직연금 총 적립액을
    간이 추정 대신 실제 기록 누적으로 보여주기 위한 값. */
export async function getPriorSeveranceAccrualTotal(
  coachId: number,
  beforeYearMonth: string,
): Promise<number> {
  const result = await query<{ total: string }>(
    `SELECT COALESCE(SUM(monthly), 0) AS total FROM (
       SELECT DISTINCT ON (year_month)
         COALESCE((result->>'severanceMonthlyAccrual')::numeric, 0) AS monthly
       FROM payroll_records
       WHERE coach_id = $1 AND year_month < $2
       ORDER BY year_month, created_at DESC
     ) AS latest_per_month`,
    [coachId, beforeYearMonth],
  );
  return Number(result.rows[0]?.total ?? 0);
}

/** 코치의 소개 결제 내역(coach_referral_entries)을 최신순으로 조회한다. 이
    목록은 특정 급여 월에 종속되지 않고, 관리자가 삭제하기 전까지 계속
    인센티브 산정에 반영된다. */
export async function listCoachReferralEntries(coachId: number): Promise<CoachReferralEntryRow[]> {
  const result = await query<CoachReferralEntryRow>(
    `SELECT * FROM coach_referral_entries WHERE coach_id = $1 ORDER BY created_at DESC`,
    [coachId],
  );
  return result.rows;
}

export async function addCoachReferralEntry(
  coachId: number,
  note: string,
  amount: number,
): Promise<CoachReferralEntryRow> {
  const result = await query<CoachReferralEntryRow>(
    `INSERT INTO coach_referral_entries (coach_id, note, amount) VALUES ($1, $2, $3) RETURNING *`,
    [coachId, note, amount],
  );
  return result.rows[0];
}

export async function deleteCoachReferralEntry(id: number): Promise<void> {
  await query(`DELETE FROM coach_referral_entries WHERE id = $1`, [id]);
}

/** 저장된 4대보험 요율 설정을 읽는다. 저장된 값이 없으면(대표가 아직 한
    번도 고치지 않았으면) config.ts의 기본값을 그대로 돌려준다. */
export async function getInsuranceRates(): Promise<InsuranceRates> {
  const result = await query<InsuranceSettingsRow>(
    `SELECT * FROM insurance_settings WHERE id = 1`,
  );
  const row = result.rows[0];
  if (!row) return DEFAULT_INSURANCE_RATES;
  return {
    nationalPensionRate: row.national_pension_rate,
    nationalPensionCap: row.national_pension_cap,
    healthInsuranceRate: row.health_insurance_rate,
    longTermCareRateOfHealthInsurance: row.long_term_care_rate,
    employmentInsuranceRate: row.employment_insurance_rate,
  };
}

export async function saveInsuranceRates(rates: InsuranceRates): Promise<InsuranceRates> {
  await query(
    `INSERT INTO insurance_settings
       (id, national_pension_rate, national_pension_cap, health_insurance_rate,
        long_term_care_rate, employment_insurance_rate, updated_at)
     VALUES (1, $1, $2, $3, $4, $5, now())
     ON CONFLICT (id) DO UPDATE SET
       national_pension_rate = EXCLUDED.national_pension_rate,
       national_pension_cap = EXCLUDED.national_pension_cap,
       health_insurance_rate = EXCLUDED.health_insurance_rate,
       long_term_care_rate = EXCLUDED.long_term_care_rate,
       employment_insurance_rate = EXCLUDED.employment_insurance_rate,
       updated_at = now()`,
    [
      rates.nationalPensionRate,
      rates.nationalPensionCap,
      rates.healthInsuranceRate,
      rates.longTermCareRateOfHealthInsurance,
      rates.employmentInsuranceRate,
    ],
  );
  return rates;
}
