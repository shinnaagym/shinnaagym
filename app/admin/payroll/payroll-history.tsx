"use client";

import { Fragment, useEffect, useState } from "react";
import type { CoachRow, EmploymentType, PayrollRecordRow } from "@/lib/db";
import type { ReferralEntry } from "@/lib/payroll";
import type { PayrollResult } from "@/lib/payroll/calculate";
import { isRegularPayScale } from "@/lib/payroll/config";
import { MandatoryGauge, PayComposition, PayrollSpecCard } from "./payroll-result";

function formatWon(n: number): string {
  return `₩${Math.round(n).toLocaleString("ko-KR")}`;
}

const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  regular: "정직원",
  freelancer: "프리랜서",
  team_lead: "팀장",
  owner: "대표",
};

/** PayrollRecordEditForm이 주고받는, 수동으로 고칠 수 있는 금액 항목들
    (app/api/admin/payroll/[id]/route.ts의 PATCH 입력과 같은 모양). */
interface EditState {
  baseSalary: string;
  mealAllowance: string;
  lessonFee1on1: string;
  lessonFee2on1: string;
  teamLeadAllowance: string;
  referralIncentive: string;
  overtimeFeeAmount: string;
  severanceMonthlyAccrual: string;
  severanceEstimate: string;
  insuranceBaseAmount: string;
  nationalPension: string;
  healthInsurance: string;
  longTermCare: string;
  employmentInsurance: string;
  incomeTax: string;
  freelancerWithholding: string;
}

function toEditState(result: PayrollResult): EditState {
  return {
    baseSalary: String(result.baseSalary),
    mealAllowance: String(result.mealAllowance),
    lessonFee1on1: String(result.lessonFee1on1),
    lessonFee2on1: String(result.lessonFee2on1),
    teamLeadAllowance: String(result.teamLeadAllowance),
    referralIncentive: String(result.referralIncentive),
    overtimeFeeAmount: String(result.overtimeFeeAmount),
    severanceMonthlyAccrual: result.severanceMonthlyAccrual == null ? "" : String(result.severanceMonthlyAccrual),
    severanceEstimate: result.severanceEstimate == null ? "" : String(result.severanceEstimate),
    insuranceBaseAmount: String(result.insuranceBaseAmount),
    nationalPension: String(result.deductions.nationalPension),
    healthInsurance: String(result.deductions.healthInsurance),
    longTermCare: String(result.deductions.longTermCare),
    employmentInsurance: String(result.deductions.employmentInsurance),
    incomeTax: String(result.deductions.incomeTax),
    freelancerWithholding: String(result.deductions.freelancerWithholding),
  };
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="block text-xs text-ink/50 mb-1">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
      />
    </label>
  );
}

function PayrollRecordEditForm({
  record,
  onCancel,
  onSaved,
}: {
  record: PayrollRecordRow;
  onCancel: () => void;
  onSaved: (updated: PayrollRecordRow) => void;
}) {
  const result = record.result as PayrollResult;
  const [edit, setEdit] = useState<EditState>(() => toEditState(result));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const regularScale = isRegularPayScale(result.employmentType);
  const hasSeverance = result.severanceMonthlyAccrual !== null;

  function set<K extends keyof EditState>(key: K, v: string) {
    setEdit((prev) => ({ ...prev, [key]: v }));
  }

  // 합계 미리보기 — 실제 계산은 서버에서 다시 하지만(클라이언트 값을 신뢰하지
  // 않음), 저장 전에 바로바로 확인할 수 있게 같은 식으로 미리 더해 보여준다.
  const n = (v: string) => Number(v) || 0;
  const previewGrossPay =
    n(edit.baseSalary) +
    n(edit.mealAllowance) +
    n(edit.lessonFee1on1) +
    n(edit.lessonFee2on1) +
    n(edit.teamLeadAllowance) +
    n(edit.referralIncentive) +
    n(edit.overtimeFeeAmount);
  const previewDeduction = regularScale
    ? n(edit.nationalPension) + n(edit.healthInsurance) + n(edit.longTermCare) + n(edit.employmentInsurance) + n(edit.incomeTax)
    : n(edit.freelancerWithholding);
  const previewNetPay = previewGrossPay - previewDeduction;

  async function handleSubmit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/payroll/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseSalary: n(edit.baseSalary),
          mealAllowance: n(edit.mealAllowance),
          lessonFee1on1: n(edit.lessonFee1on1),
          lessonFee2on1: n(edit.lessonFee2on1),
          teamLeadAllowance: n(edit.teamLeadAllowance),
          referralIncentive: n(edit.referralIncentive),
          overtimeFeeAmount: n(edit.overtimeFeeAmount),
          severanceMonthlyAccrual: hasSeverance ? n(edit.severanceMonthlyAccrual) : null,
          severanceEstimate: hasSeverance ? n(edit.severanceEstimate) : null,
          insuranceBaseAmount: n(edit.insuranceBaseAmount),
          nationalPension: n(edit.nationalPension),
          healthInsurance: n(edit.healthInsurance),
          longTermCare: n(edit.longTermCare),
          employmentInsurance: n(edit.employmentInsurance),
          incomeTax: n(edit.incomeTax),
          freelancerWithholding: n(edit.freelancerWithholding),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.record) {
        setError(data?.error ?? "저장에 실패했어요.");
        return;
      }
      onSaved(data.record);
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-coral/40 bg-white shadow-sm p-5 space-y-4">
      <div>
        <h3 className="font-display text-base mb-3">지급 항목</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NumberField label="기본급" value={edit.baseSalary} onChange={(v) => set("baseSalary", v)} />
          <NumberField label="식대(비과세)" value={edit.mealAllowance} onChange={(v) => set("mealAllowance", v)} />
          <NumberField label="수업료(1:1)" value={edit.lessonFee1on1} onChange={(v) => set("lessonFee1on1", v)} />
          <NumberField label="수업료(2:1)" value={edit.lessonFee2on1} onChange={(v) => set("lessonFee2on1", v)} />
          <NumberField label="팀장수당" value={edit.teamLeadAllowance} onChange={(v) => set("teamLeadAllowance", v)} />
          <NumberField
            label="소개 인센티브"
            value={edit.referralIncentive}
            onChange={(v) => set("referralIncentive", v)}
          />
          <NumberField
            label="시간외수당"
            value={edit.overtimeFeeAmount}
            onChange={(v) => set("overtimeFeeAmount", v)}
          />
        </div>
        <p className="text-xs text-ink/40 mt-2">총지급액은 위 항목 합계로 자동 계산돼요: {formatWon(previewGrossPay)}</p>
      </div>

      {hasSeverance && (
        <div className="pt-4 border-t border-line/60">
          <h3 className="font-display text-base mb-3">퇴직연금(DC형) 적립</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <NumberField
              label="이번 달 적립액"
              value={edit.severanceMonthlyAccrual}
              onChange={(v) => set("severanceMonthlyAccrual", v)}
            />
            <NumberField
              label="총 적립액"
              value={edit.severanceEstimate}
              onChange={(v) => set("severanceEstimate", v)}
            />
          </div>
        </div>
      )}

      <div className="pt-4 border-t border-line/60">
        <h3 className="font-display text-base mb-3">4대보험·실지급액</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {regularScale && (
            <NumberField
              label="보수월액"
              value={edit.insuranceBaseAmount}
              onChange={(v) => set("insuranceBaseAmount", v)}
            />
          )}
          {regularScale ? (
            <>
              <NumberField
                label="국민연금"
                value={edit.nationalPension}
                onChange={(v) => set("nationalPension", v)}
              />
              <NumberField
                label="건강보험"
                value={edit.healthInsurance}
                onChange={(v) => set("healthInsurance", v)}
              />
              <NumberField
                label="장기요양보험"
                value={edit.longTermCare}
                onChange={(v) => set("longTermCare", v)}
              />
              <NumberField
                label="고용보험"
                value={edit.employmentInsurance}
                onChange={(v) => set("employmentInsurance", v)}
              />
              <NumberField label="원천세" value={edit.incomeTax} onChange={(v) => set("incomeTax", v)} />
            </>
          ) : (
            <NumberField
              label="원천징수(3.3%)"
              value={edit.freelancerWithholding}
              onChange={(v) => set("freelancerWithholding", v)}
            />
          )}
        </div>
        <p className="text-xs text-ink/40 mt-2">실지급액은 총지급액 - 공제합계로 자동 계산돼요: {formatWon(previewNetPay)}</p>
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={saving}
          className="rounded-full bg-coral text-white px-5 py-2 text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
        >
          {saving ? "저장 중..." : "수정 내용 저장"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-full border border-line px-5 py-2 text-sm font-medium text-ink/60 hover:bg-bone transition disabled:opacity-50"
        >
          취소
        </button>
        {error && <span className="text-sm text-coral">{error}</span>}
      </div>
    </div>
  );
}

function PayrollRecordDetail({
  record,
  onUpdated,
}: {
  record: PayrollRecordRow;
  onUpdated: (updated: PayrollRecordRow) => void;
}) {
  const result = record.result as PayrollResult;
  const referralEntries = (record.referral_entries as ReferralEntry[] | null) ?? [];
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <div className="px-1 py-3">
        <PayrollRecordEditForm
          record={record}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            onUpdated(updated);
            setEditing(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3 px-1 py-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        {record.is_manually_edited && (
          <span className="text-xs text-coral font-medium">직접 수정한 금액이에요</span>
        )}
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="ml-auto rounded-full border border-line px-4 py-1.5 text-sm font-medium text-ink/60 hover:bg-bone transition"
        >
          수정
        </button>
      </div>
      <PayrollSpecCard
        employeeName={record.employee_name}
        yearMonth={record.year_month}
        result={result}
        referralEntries={referralEntries}
      />
      <div className="rounded-2xl border border-line/60 bg-white shadow-sm p-5">
        <h3 className="font-display text-base mb-3">의무수업 진행 현황</h3>
        <MandatoryGauge result={result} />
      </div>
      <div className="rounded-2xl border border-line/60 bg-white shadow-sm p-5">
        <h3 className="font-display text-base mb-3">지급 항목 구성</h3>
        <PayComposition result={result} />
      </div>
    </div>
  );
}

export function PayrollHistory({ coaches }: { coaches: CoachRow[] }) {
  const [yearMonth, setYearMonth] = useState("");
  const [coachId, setCoachId] = useState("");
  const [records, setRecords] = useState<PayrollRecordRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadRecords() {
      const params = new URLSearchParams();
      if (yearMonth) params.set("yearMonth", yearMonth);
      if (coachId) params.set("coachId", coachId);
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/payroll?${params.toString()}`);
        const data = res.ok ? await res.json() : { records: [] };
        if (!cancelled) setRecords(data.records ?? []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadRecords();
    return () => {
      cancelled = true;
    };
  }, [yearMonth, coachId]);

  async function handleDelete(id: number) {
    if (!window.confirm("이 급여 이력을 삭제할까요?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/payroll/${id}`, { method: "DELETE" });
      if (!res.ok) {
        window.alert("삭제에 실패했어요.");
        return;
      }
      setRecords((prev) => prev.filter((r) => r.id !== id));
      setExpandedId((prev) => (prev === id ? null : prev));
    } finally {
      setDeletingId(null);
    }
  }

  function toggleExpanded(id: number) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  function handleUpdated(updated: PayrollRecordRow) {
    setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <input
          type="month"
          value={yearMonth}
          onChange={(e) => setYearMonth(e.target.value)}
          className="rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
        />
        <select
          value={coachId}
          onChange={(e) => setCoachId(e.target.value)}
          className="rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
        >
          <option value="">전체 직원</option>
          {coaches.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {(yearMonth || coachId) && (
          <button
            type="button"
            onClick={() => {
              setYearMonth("");
              setCoachId("");
            }}
            className="text-xs text-ink/50 hover:underline"
          >
            필터 초기화
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-ink/40 py-8 text-center">불러오는 중…</p>
      ) : records.length === 0 ? (
        <div className="rounded-2xl bg-white border border-line/60 px-5 py-8 text-center text-ink/40 text-sm">
          저장된 급여 이력이 없어요.
        </div>
      ) : (
        <>
          <p className="text-xs text-ink/40 mb-2 sm:hidden">항목을 눌러 자세히 볼 수 있어요.</p>
          {/* 좁은 화면에서는 표 대신 항목별 카드로 쌓아 열이 서로 겹치지 않게 한다. */}
          <div className="sm:hidden space-y-2">
            {records.map((r) => (
              <div key={r.id}>
                <div
                  onClick={() => toggleExpanded(r.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleExpanded(r.id);
                    }
                  }}
                  className="w-full text-left rounded-2xl bg-white border border-line/60 shadow-sm px-4 py-3 text-sm hover:border-coral/40 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="font-medium">
                      {r.employee_name}{" "}
                      <span className="text-xs text-ink/40 font-normal">
                        {EMPLOYMENT_TYPE_LABEL[r.employment_type]} · {r.year_month}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(r.id);
                      }}
                      disabled={deletingId === r.id}
                      className="text-xs text-coral hover:opacity-70 disabled:opacity-50 whitespace-nowrap"
                    >
                      {deletingId === r.id ? "삭제 중..." : "삭제"}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-ink/60">
                    <span>근속</span>
                    <span>{(r.result as PayrollResult)?.tenureLabel ?? "-"}</span>
                  </div>
                  <div className="flex items-center justify-between text-ink/60">
                    <span>총지급액</span>
                    <span>{formatWon((r.result as PayrollResult)?.grossPay ?? 0)}</span>
                  </div>
                  <div className="flex items-center justify-between font-medium">
                    <span>실지급액</span>
                    <span>{formatWon((r.result as PayrollResult)?.netPay ?? 0)}</span>
                  </div>
                  <p className="text-xs text-ink/40 mt-1.5">
                    {new Date(r.created_at).toLocaleString("ko-KR")} 저장
                  </p>
                </div>
                {expandedId === r.id && <PayrollRecordDetail record={r} onUpdated={handleUpdated} />}
              </div>
            ))}
          </div>

          <div className="hidden sm:block rounded-2xl bg-white border border-line/60 shadow-sm overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="text-left text-ink/50 text-xs border-b border-line/60">
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">정산월</th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">이름</th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">고용형태</th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">근속</th>
                  <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">총지급액</th>
                  <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">실지급액</th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">저장일시</th>
                  <th className="px-4 py-2.5 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  const result = r.result as PayrollResult;
                  const isExpanded = expandedId === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr
                        onClick={() => toggleExpanded(r.id)}
                        className="border-b border-line/40 last:border-0 cursor-pointer hover:bg-bone/40 transition"
                      >
                        <td className="px-4 py-2.5 whitespace-nowrap">{r.year_month}</td>
                        <td className="px-4 py-2.5">{r.employee_name}</td>
                        <td className="px-4 py-2.5">
                          {EMPLOYMENT_TYPE_LABEL[r.employment_type]}
                        </td>
                        <td className="px-4 py-2.5">{result?.tenureLabel ?? "-"}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {formatWon(result?.grossPay ?? 0)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap font-medium">
                          {formatWon(result?.netPay ?? 0)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-ink/50 text-xs">
                          {new Date(r.created_at).toLocaleString("ko-KR")}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(r.id);
                            }}
                            disabled={deletingId === r.id}
                            className="text-xs text-coral hover:opacity-70 disabled:opacity-50 whitespace-nowrap"
                          >
                            {deletingId === r.id ? "삭제 중..." : "삭제"}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border-b border-line/40 last:border-0">
                          <td colSpan={8} className="bg-bone/20 px-4">
                            <PayrollRecordDetail record={r} onUpdated={handleUpdated} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
