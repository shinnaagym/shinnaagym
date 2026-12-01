"use client";

import { useEffect, useState } from "react";
import type { EmploymentType } from "@/lib/db";
import type { InsuranceRates } from "@/lib/payroll";
import { calculatePayroll, type PayrollResult } from "@/lib/payroll/calculate";
import { addMonthsToKey } from "@/lib/date";
import { formatWon } from "./payroll-result";

/** 급여 계산 화면에서, 현재 보고 있는 달의 코치가 "직전 달"에 받았을 급여를
    저장 여부와 무관하게 참고용으로 보여준다. 저장된 payroll_records가 있어야
    보이는 '월별 이력'과 달리, 그 달 진행 수업 횟수만으로 그 자리에서 다시
    계산해 보여주는 것이라 — 실제로 그 달에 저장한 명세서와는 (원천세처럼
    매달 손으로 입력하는 값이 빠져있어) 다를 수 있다. */
export function PreviousMonthSummary({
  coachId,
  coachName,
  employmentType,
  hiredAt,
  isTeamLead,
  currentYearMonth,
  insuranceRates,
  referralSupplyAmount,
  declaredMonthlyCompensation,
  mandatorySessionsOverride,
}: {
  coachId: number;
  coachName: string;
  employmentType: EmploymentType;
  hiredAt: string;
  isTeamLead: boolean;
  currentYearMonth: string;
  insuranceRates: InsuranceRates;
  referralSupplyAmount: number;
  declaredMonthlyCompensation: number | null;
  mandatorySessionsOverride: number | null;
}) {
  const previousYearMonth = addMonthsToKey(currentYearMonth, -1);
  // 입사 전 달이면(예: 입사 첫 달을 보고 있는 경우) 보여줄 급여 자체가 없다.
  const hiredBeforePreviousMonth = hiredAt.length >= 7 && hiredAt.slice(0, 7) <= previousYearMonth;
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<PayrollResult | null>(null);

  useEffect(() => {
    if (!hiredBeforePreviousMonth) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [countsRes, severanceRes] = await Promise.all([
          fetch(`/api/admin/payroll/session-counts?coachId=${coachId}&yearMonth=${previousYearMonth}`),
          fetch(`/api/admin/payroll/severance-accrual?coachId=${coachId}&yearMonth=${previousYearMonth}`),
        ]);
        const counts = countsRes.ok ? await countsRes.json() : null;
        const severance = severanceRes.ok ? await severanceRes.json() : null;
        if (cancelled || !counts) return;
        setResult(
          calculatePayroll({
            employmentType,
            hiredAt,
            yearMonth: previousYearMonth,
            isTeamLead,
            sessionCount1on1: counts.sessionCount1on1 ?? 0,
            sessionCount2on1: counts.sessionCount2on1 ?? 0,
            sessionDates1on1: Array.isArray(counts.sessionDates1on1) ? counts.sessionDates1on1 : undefined,
            sessions: Array.isArray(counts.sessions) ? counts.sessions : undefined,
            referralSupplyAmount,
            insuranceRates,
            declaredMonthlyCompensation,
            mandatorySessionsOverride,
            priorSeveranceAccrualTotal:
              typeof severance?.priorSeveranceAccrualTotal === "number"
                ? severance.priorSeveranceAccrualTotal
                : null,
          }),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    hiredBeforePreviousMonth,
    coachId,
    previousYearMonth,
    employmentType,
    hiredAt,
    isTeamLead,
    referralSupplyAmount,
    insuranceRates,
    declaredMonthlyCompensation,
    mandatorySessionsOverride,
  ]);

  if (!hiredBeforePreviousMonth) return null;
  if (loading) {
    return <p className="text-xs text-ink/40 mb-4">{previousYearMonth} 급여 불러오는 중...</p>;
  }
  if (!result) return null;

  return (
    <div className="rounded-2xl border border-line/60 bg-bone/40 p-4 mb-4 text-sm">
      <p className="text-xs text-ink/50 mb-2">
        {previousYearMonth} {coachName}님 급여 (저장 여부와 무관하게 참고용으로 다시 계산한 값 — 원천세 등
        매달 손으로 입력하는 값은 반영되지 않아요)
      </p>
      <div className="flex items-center justify-between py-0.5">
        <span className="text-ink/60">총지급액</span>
        <span>{formatWon(result.grossPay)}</span>
      </div>
      <div className="flex items-center justify-between py-0.5 font-semibold">
        <span>실지급액(원천세 미반영)</span>
        <span>{formatWon(result.netPay)}</span>
      </div>
      {result.severanceMonthlyAccrual !== null && (
        <div className="flex items-center justify-between py-0.5">
          <span className="text-ink/60">퇴직연금 적립액</span>
          <span>{formatWon(result.severanceMonthlyAccrual)}</span>
        </div>
      )}
    </div>
  );
}
