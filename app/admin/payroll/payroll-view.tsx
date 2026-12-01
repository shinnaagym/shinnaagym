"use client";

import { useEffect, useMemo, useState } from "react";
import { addMonthsToKey } from "@/lib/date";
import type { CoachReferralEntryRow, CoachRow, EmploymentType } from "@/lib/db";
import type { InsuranceRates } from "@/lib/payroll";
import {
  calculatePayroll,
  computeReferralAmountTotal,
  type AllocationOrder,
  type PayrollInput,
  type SessionRecord,
} from "@/lib/payroll/calculate";
import { isRegularPayScale } from "@/lib/payroll/config";
import { PrintButton } from "@/app/components/PrintButton";
import { PayrollResultCards } from "./payroll-result";
import { PreviousMonthSummary } from "./previous-month-summary";
import { PayrollHistory } from "./payroll-history";
import { PayrollInsuranceSettings } from "./payroll-insurance-settings";

const TENURE_BUCKETS = ["under1", "1to2", "over2"] as const;

const ALLOCATION_OPTIONS: Array<{ value: AllocationOrder; label: string }> = [
  { value: "proportional", label: "진행 비율 안분" },
  { value: "1on1-first", label: "낮은 단가(1:1)부터 차감" },
  { value: "2on1-first", label: "높은 단가(2:1)부터 차감" },
];

const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  regular: "정직원",
  freelancer: "프리랜서",
  team_lead: "팀장",
  owner: "대표",
};

export function PayrollView({
  coaches,
  defaultYearMonth,
  initialInsuranceRates,
}: {
  coaches: CoachRow[];
  defaultYearMonth: string;
  initialInsuranceRates: InsuranceRates;
}) {
  const [tab, setTab] = useState<"calc" | "history" | "rates">("calc");
  const [insuranceRates, setInsuranceRates] = useState<InsuranceRates>(initialInsuranceRates);

  const [coachSelection, setCoachSelection] = useState<string>("");
  const [manualName, setManualName] = useState("");
  const [employmentType, setEmploymentType] = useState<EmploymentType>("regular");
  const [hiredAt, setHiredAt] = useState("");
  const [isTeamLead, setIsTeamLead] = useState(false);
  const [yearMonth, setYearMonth] = useState(defaultYearMonth);
  const [sessionCount1on1, setSessionCount1on1] = useState("0");
  const [sessionCount2on1, setSessionCount2on1] = useState("0");
  // 자동으로 불러온 1:1 수업의 실제 날짜 목록(세션 날짜 단위 근속 구간 정밀
  // 계산용). sessionCount1on1을 직접 손으로 고치면 이 목록과 개수가 어긋나
  // calculatePayroll이 자동으로 정밀 계산을 건너뛰고 기존 방식으로 돌아간다.
  const [sessionDates1on1, setSessionDates1on1] = useState<string[]>([]);
  // 자동으로 불러온 수업 전체(1:1+2:1) 목록(시간외수당 계산용). 위와 같은
  // 이유로, sessionCount1on1/2on1을 직접 손으로 고치면 길이가 어긋나
  // calculatePayroll이 시간외수당을 0으로 처리한다.
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  // "직접 입력"(coachId 없는 수동 입력) 모드에서만 쓰는 휘발성 임시 입력란 —
  // 코치 id가 있는 정식 직원은 아래 coachReferralEntries(서버 영구 보관)를 쓴다.
  const [referralEntries, setReferralEntries] = useState<Array<{ note: string; amount: string }>>([
    { note: "", amount: "" },
  ]);
  // 코치별로 영구 보관되는 소개 결제 내역(coach_referral_entries). 특정
  // 정산월에 종속되지 않고, 관리자가 명시적으로 삭제하기 전까지는 급여를
  // 계산할 때마다 계속 같은 항목이 인센티브 산정에 반영된다.
  const [coachReferralEntries, setCoachReferralEntries] = useState<CoachReferralEntryRow[]>([]);
  const [loadingCoachReferralEntries, setLoadingCoachReferralEntries] = useState(false);
  const [newReferralNote, setNewReferralNote] = useState("");
  const [newReferralAmount, setNewReferralAmount] = useState("");
  const [addingReferralEntry, setAddingReferralEntry] = useState(false);
  const [referralEntryError, setReferralEntryError] = useState<string | null>(null);
  const [allocationOrder, setAllocationOrder] = useState<AllocationOrder>("proportional");
  const [loadingCounts, setLoadingCounts] = useState(false);
  // 이 코치의 과거 달들에 실제로 저장된 퇴직연금 적립액 합계(없으면 null —
  // 수동 입력 모드이거나 아직 못 불러온 상태. calculatePayroll은 이 값이
  // null이면 근속일수 기반 간이 추정으로 대체한다).
  const [priorSeveranceAccrualTotal, setPriorSeveranceAccrualTotal] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 직원별로 신고해둔 4대보험 산정 기준 보수월액. coaches prop을 초기값으로
  // 시작해, 저장에 성공하면 그 결과로만 갱신한다(서버 재조회 없이 화면에
  // 바로 반영하기 위함).
  const [savedDeclaredComp, setSavedDeclaredComp] = useState<Record<number, number | null>>(() =>
    Object.fromEntries(coaches.map((c) => [c.id, c.declared_monthly_compensation])),
  );
  const [declaredMonthlyCompensation, setDeclaredMonthlyCompensation] = useState("");
  const [savingDeclaredComp, setSavingDeclaredComp] = useState(false);
  const [declaredCompMessage, setDeclaredCompMessage] = useState<string | null>(null);

  // 월 의무수업(타임) 횟수를 근속기간과 무관하게 고정해둔 직원(예: 장동진).
  // declaredMonthlyCompensation과 같은 패턴 — coaches prop을 초기값으로
  // 시작해, 저장에 성공하면 그 결과로만 갱신한다.
  const [savedMandatorySessionsOverride, setSavedMandatorySessionsOverride] = useState<
    Record<number, number | null>
  >(() => Object.fromEntries(coaches.map((c) => [c.id, c.mandatory_sessions_override])));
  const [mandatorySessionsOverride, setMandatorySessionsOverride] = useState("");
  const [savingMandatorySessionsOverride, setSavingMandatorySessionsOverride] = useState(false);
  const [mandatorySessionsOverrideMessage, setMandatorySessionsOverrideMessage] = useState<string | null>(
    null,
  );

  // 정직원/팀장의 그 달 원천세(근로소득세+지방소득세). 국세청 근로소득 간이세액표가
  // 급여·부양가족 수에 따라 달라지는 조견표라 자동 계산하지 않고, 관리자가 그 표에서
  // 조회한 금액을 달마다 직접 입력한다(직원별로 저장해두지 않음).
  const [withholdingIncomeTax, setWithholdingIncomeTax] = useState("");

  const selectedCoach = useMemo(
    () =>
      coachSelection && coachSelection !== "manual"
        ? coaches.find((c) => c.id === Number(coachSelection)) ?? null
        : null,
    [coachSelection, coaches],
  );

  // 코치를 바꾸면 등록해둔 고용정보를 자동으로 불러온다(직접 수정 가능). 렌더링
  // 도중 선택이 바뀐 걸 감지해 상태를 조정하는 패턴이라 useEffect를 쓰지 않는다.
  const [appliedCoachSelection, setAppliedCoachSelection] = useState(coachSelection);
  if (coachSelection !== appliedCoachSelection) {
    setAppliedCoachSelection(coachSelection);
    if (selectedCoach) {
      setEmploymentType(selectedCoach.employment_type);
      setHiredAt(selectedCoach.hired_at);
      setIsTeamLead(selectedCoach.is_team_lead);
      const saved = savedDeclaredComp[selectedCoach.id];
      setDeclaredMonthlyCompensation(saved != null ? String(saved) : "");
      setDeclaredCompMessage(null);
      const savedOverride = savedMandatorySessionsOverride[selectedCoach.id];
      setMandatorySessionsOverride(savedOverride != null ? String(savedOverride) : "");
      setMandatorySessionsOverrideMessage(null);
    }
    // 코치를 바꾸면 이전 코치의 1:1 수업 날짜 목록을 즉시 비워, 아직 새
    // 목록을 불러오기 전 잠깐 동안 엉뚱한 날짜가 쓰이지 않게 한다.
    setSessionDates1on1([]);
    setSessions([]);
    // 원천세도 직원마다·달마다 다른 금액이라 자동으로 넘어오면 안 돼서,
    // 코치를 바꾸면 이전 직원 값이 남아있지 않게 비운다.
    setWithholdingIncomeTax("");
    // 소개 결제 내역도 코치마다 다른 영구 보관 목록이라, 코치를 바꾸면(또는
    // 직접 입력 모드로 바꾸면) 이전 코치 목록이 잠깐이라도 남아있지 않게 비운다.
    // 새 코치의 목록은 아래 useEffect가 비동기로 불러와 채운다.
    setCoachReferralEntries([]);
    // 퇴직연금 과거 누적 적립액도 코치마다 다른 값이라, 코치를 바꾸면(또는
    // 직접 입력 모드로 바꾸면) 이전 코치 값이 남아있지 않게 비운다. 새 코치의
    // 값은 아래 useEffect가 비동기로 불러와 채운다.
    setPriorSeveranceAccrualTotal(null);
    // 자동 저장 상태 표시도 이전 코치 것이 남아있지 않게 비운다.
    setAutoSaveStatus("idle");
  }

  // 코치+정산월이 정해지면 그 달 진행 수업 횟수를 자동으로 불러온다(수동 보정 가능).
  useEffect(() => {
    if (!selectedCoach || !yearMonth) return;
    const coachId = selectedCoach.id;
    let cancelled = false;
    async function loadSessionCounts() {
      setLoadingCounts(true);
      try {
        const res = await fetch(
          `/api/admin/payroll/session-counts?coachId=${coachId}&yearMonth=${yearMonth}`,
        );
        const data = res.ok ? await res.json() : null;
        if (cancelled || !data) return;
        setSessionCount1on1(String(data.sessionCount1on1 ?? 0));
        setSessionCount2on1(String(data.sessionCount2on1 ?? 0));
        setSessionDates1on1(Array.isArray(data.sessionDates1on1) ? data.sessionDates1on1 : []);
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      } finally {
        if (!cancelled) setLoadingCounts(false);
      }
    }
    void loadSessionCounts();
    return () => {
      cancelled = true;
    };
  }, [selectedCoach, yearMonth]);

  // 코치+정산월이 정해지면 퇴직연금 총 적립액 미리보기용으로, 그 코치의 과거
  // 달들에 실제로 저장된 적립액 합계를 불러온다(수동 입력 모드는 조회할
  // coachId가 없으니 건너뛴다 — 비우는 건 위 렌더링 중 상태 조정 블록이
  // 코치를 바꾸는 순간 바로 처리하고, calculatePayroll은 null이면 간이
  // 추정으로 대체한다).
  useEffect(() => {
    if (!selectedCoach || !yearMonth) return;
    const coachId = selectedCoach.id;
    let cancelled = false;
    async function loadPriorSeveranceAccrualTotal() {
      try {
        const res = await fetch(
          `/api/admin/payroll/severance-accrual?coachId=${coachId}&yearMonth=${yearMonth}`,
        );
        const data = res.ok ? await res.json() : null;
        if (cancelled) return;
        setPriorSeveranceAccrualTotal(
          typeof data?.priorSeveranceAccrualTotal === "number" ? data.priorSeveranceAccrualTotal : null,
        );
      } catch {
        if (!cancelled) setPriorSeveranceAccrualTotal(null);
      }
    }
    void loadPriorSeveranceAccrualTotal();
    return () => {
      cancelled = true;
    };
  }, [selectedCoach, yearMonth]);

  // 코치가 정해지면(정산월과 무관) 그 코치의 소개 결제 내역을 영구 보관함에서
  // 불러온다. 코치가 없으면(직접 입력 모드) 보관할 coachId가 없으니 건너뛴다
  // (비우는 건 위 렌더링 중 상태 조정 블록이 코치를 바꾸는 순간 바로 처리).
  useEffect(() => {
    if (!selectedCoach) return;
    const coachId = selectedCoach.id;
    let cancelled = false;
    async function loadReferralEntries() {
      setLoadingCoachReferralEntries(true);
      try {
        const res = await fetch(`/api/admin/payroll/referral-entries?coachId=${coachId}`);
        const data = res.ok ? await res.json() : null;
        if (cancelled || !data) return;
        setCoachReferralEntries(Array.isArray(data.entries) ? data.entries : []);
      } finally {
        if (!cancelled) setLoadingCoachReferralEntries(false);
      }
    }
    void loadReferralEntries();
    return () => {
      cancelled = true;
    };
  }, [selectedCoach]);

  const employeeName =
    coachSelection === "manual" ? manualName.trim() : (selectedCoach?.name ?? "");

  function addReferralEntry() {
    setReferralEntries((prev) => [...prev, { note: "", amount: "" }]);
  }

  function updateReferralEntry(index: number, patch: Partial<{ note: string; amount: string }>) {
    setReferralEntries((prev) => prev.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  }

  function removeReferralEntry(index: number) {
    setReferralEntries((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  async function addPersistedReferralEntry() {
    if (!selectedCoach) return;
    const amount = Number(newReferralAmount) || 0;
    if (!newReferralNote.trim() && amount <= 0) {
      setReferralEntryError("내용이나 금액을 입력해주세요.");
      return;
    }
    setAddingReferralEntry(true);
    setReferralEntryError(null);
    try {
      const res = await fetch("/api/admin/payroll/referral-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coachId: selectedCoach.id, note: newReferralNote.trim(), amount }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setReferralEntryError(data?.error ?? "저장에 실패했어요.");
        return;
      }
      setCoachReferralEntries((prev) => [data.entry, ...prev]);
      setNewReferralNote("");
      setNewReferralAmount("");
    } catch {
      setReferralEntryError("네트워크 오류가 발생했어요.");
    } finally {
      setAddingReferralEntry(false);
    }
  }

  async function removePersistedReferralEntry(id: number) {
    const removed = coachReferralEntries.find((e) => e.id === id);
    setCoachReferralEntries((prev) => prev.filter((e) => e.id !== id));
    try {
      const res = await fetch(`/api/admin/payroll/referral-entries/${id}`, { method: "DELETE" });
      if (!res.ok && removed) {
        setCoachReferralEntries((prev) => [removed, ...prev]);
        setReferralEntryError("삭제에 실패했어요.");
      }
    } catch {
      if (removed) setCoachReferralEntries((prev) => [removed, ...prev]);
      setReferralEntryError("네트워크 오류가 발생했어요.");
    }
  }

  // 코치 id가 있으면(정식 직원) 서버에 영구 보관된 소개 결제 내역 합계를,
  // 없으면(직접 입력 모드) 휘발성 임시 입력란 합계를 인센티브 산정 기준으로 쓴다.
  const referralSupplyAmount = selectedCoach
    ? coachReferralEntries.reduce((sum, e) => sum + e.amount, 0)
    : computeReferralAmountTotal(
        referralEntries.map((e) => ({ note: e.note, amount: Number(e.amount) || 0 })),
      );

  const declaredMonthlyCompensationValue = declaredMonthlyCompensation.trim()
    ? Number(declaredMonthlyCompensation) || null
    : null;
  const mandatorySessionsOverrideValue = mandatorySessionsOverride.trim()
    ? Number(mandatorySessionsOverride) || null
    : null;
  const withholdingIncomeTaxValue = Math.max(0, Number(withholdingIncomeTax) || 0);

  const baseInput: PayrollInput = useMemo(
    () => ({
      employmentType,
      hiredAt,
      yearMonth,
      isTeamLead,
      sessionCount1on1: Number(sessionCount1on1) || 0,
      sessionCount2on1: Number(sessionCount2on1) || 0,
      sessionDates1on1,
      sessions,
      referralSupplyAmount,
      allocationOrder,
      insuranceRates,
      declaredMonthlyCompensation: declaredMonthlyCompensationValue,
      mandatorySessionsOverride: mandatorySessionsOverrideValue,
      withholdingIncomeTax: withholdingIncomeTaxValue,
      priorSeveranceAccrualTotal,
    }),
    [
      employmentType,
      hiredAt,
      yearMonth,
      isTeamLead,
      sessionCount1on1,
      sessionCount2on1,
      sessionDates1on1,
      sessions,
      referralSupplyAmount,
      allocationOrder,
      insuranceRates,
      declaredMonthlyCompensationValue,
      mandatorySessionsOverrideValue,
      withholdingIncomeTaxValue,
      priorSeveranceAccrualTotal,
    ],
  );

  async function handleSaveDeclaredComp() {
    if (!selectedCoach) return;
    const trimmed = declaredMonthlyCompensation.trim();
    if (trimmed && (!Number.isFinite(Number(trimmed)) || Number(trimmed) <= 0)) {
      setDeclaredCompMessage("보수월액은 0보다 큰 숫자여야 해요.");
      return;
    }
    const amount = trimmed ? Number(trimmed) : null;
    setSavingDeclaredComp(true);
    setDeclaredCompMessage(null);
    try {
      const res = await fetch(`/api/admin/payroll/coaches/${selectedCoach.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ declaredMonthlyCompensation: amount }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setDeclaredCompMessage(data.error ?? "저장에 실패했어요.");
        return;
      }
      setSavedDeclaredComp((prev) => ({ ...prev, [selectedCoach.id]: amount }));
      setDeclaredCompMessage(amount ? "저장했어요." : "삭제했어요. 당월 급여 기준으로 계산돼요.");
    } catch {
      setDeclaredCompMessage("네트워크 오류가 발생했어요.");
    } finally {
      setSavingDeclaredComp(false);
    }
  }

  async function handleSaveMandatorySessionsOverride() {
    if (!selectedCoach) return;
    const trimmed = mandatorySessionsOverride.trim();
    if (trimmed && (!Number.isInteger(Number(trimmed)) || Number(trimmed) <= 0)) {
      setMandatorySessionsOverrideMessage("의무수업 횟수는 0보다 큰 정수여야 해요.");
      return;
    }
    const sessions = trimmed ? Number(trimmed) : null;
    setSavingMandatorySessionsOverride(true);
    setMandatorySessionsOverrideMessage(null);
    try {
      const res = await fetch(`/api/admin/payroll/coaches/${selectedCoach.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mandatorySessionsOverride: sessions }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMandatorySessionsOverrideMessage(data.error ?? "저장에 실패했어요.");
        return;
      }
      setSavedMandatorySessionsOverride((prev) => ({ ...prev, [selectedCoach.id]: sessions }));
      setMandatorySessionsOverrideMessage(
        sessions ? "저장했어요." : "삭제했어요. 근속기간 기준으로 자동 계산돼요.",
      );
    } catch {
      setMandatorySessionsOverrideMessage("네트워크 오류가 발생했어요.");
    } finally {
      setSavingMandatorySessionsOverride(false);
    }
  }

  const result = useMemo(() => calculatePayroll(baseInput), [baseInput]);

  const comparisonEmploymentType: EmploymentType =
    employmentType === "regular" ? "freelancer" : "regular";
  const comparisonResult = useMemo(
    () => calculatePayroll({ ...baseInput, employmentType: comparisonEmploymentType }),
    [baseInput, comparisonEmploymentType],
  );

  const tenureSimulations = useMemo(
    () =>
      TENURE_BUCKETS.map((bucket) =>
        calculatePayroll({ ...baseInput, tenureBucketOverride: bucket }),
      ),
    [baseInput],
  );

  function buildSavePayload() {
    return {
      coachId: selectedCoach?.id ?? null,
      employeeName,
      ...baseInput,
      referralEntries: selectedCoach
        ? coachReferralEntries.map((e) => ({ note: e.note, amount: e.amount }))
        : referralEntries
            .filter((e) => e.note.trim() || Number(e.amount) > 0)
            .map((e) => ({ note: e.note.trim(), amount: Number(e.amount) || 0 })),
    };
  }

  async function handleSave() {
    if (!employeeName) {
      setError("직원을 선택하거나 이름을 입력해주세요.");
      return;
    }
    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/admin/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildSavePayload()),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "저장에 실패했어요.");
        return;
      }
      setSaveMessage("저장했어요. '월별 이력'에서 확인할 수 있어요.");
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  // 등록된 코치는 "이 결과 저장" 버튼 없이도 자동으로 저장된다(월/연도 버튼으로
  // 달을 옮겨 다녀도 코치+정산월 조합마다 한 행만 덮어쓰도록 savePayrollRecord가
  // ON CONFLICT로 처리하므로, 같은 달을 여러 번 봐도 중복 이력이 쌓이지 않는다).
  // 입력이 멈춘 뒤 잠깐(디바운스) 기다렸다가 저장해 타이핑 중간마다 요청을
  // 보내지 않고, 그 달 진행 수업 횟수를 아직 불러오는 중(loadingCounts)이면
  // 일시적으로 0인 값이 저장되지 않도록 기다린다. 직접 입력 모드는 코치 식별자가
  // 없어 이 자동 저장 대상이 아니다(기존처럼 수동으로 저장).
  useEffect(() => {
    if (!selectedCoach || !employeeName || loadingCounts) return;
    const payload = buildSavePayload();
    const timer = setTimeout(async () => {
      setAutoSaveStatus("saving");
      try {
        const res = await fetch("/api/admin/payroll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        setAutoSaveStatus(res.ok ? "saved" : "error");
      } catch {
        setAutoSaveStatus("error");
      }
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCoach, employeeName, baseInput, coachReferralEntries, loadingCounts]);

  return (
    <div>
      <div className="no-print flex items-center gap-1 rounded-full bg-bone/70 p-1 mb-6 w-fit">
        <button
          type="button"
          onClick={() => setTab("calc")}
          className={[
            "px-4 py-1.5 rounded-full text-sm font-medium transition-colors",
            tab === "calc" ? "bg-coral text-white shadow-sm" : "text-ink/60 hover:text-ink",
          ].join(" ")}
        >
          급여 계산
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={[
            "px-4 py-1.5 rounded-full text-sm font-medium transition-colors",
            tab === "history" ? "bg-coral text-white shadow-sm" : "text-ink/60 hover:text-ink",
          ].join(" ")}
        >
          월별 이력
        </button>
        <button
          type="button"
          onClick={() => setTab("rates")}
          className={[
            "px-4 py-1.5 rounded-full text-sm font-medium transition-colors",
            tab === "rates" ? "bg-coral text-white shadow-sm" : "text-ink/60 hover:text-ink",
          ].join(" ")}
        >
          요율 설정
        </button>
      </div>

      {tab === "history" ? (
        <PayrollHistory coaches={coaches} />
      ) : tab === "rates" ? (
        <PayrollInsuranceSettings rates={insuranceRates} onSaved={setInsuranceRates} />
      ) : (
        <div className="space-y-6">
          <div className="no-print rounded-2xl border border-line/60 bg-white shadow-sm p-5 space-y-4">
            <div>
              <label className="block text-xs text-ink/50 mb-1">직원</label>
              <div className="flex flex-wrap gap-2">
                {coaches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCoachSelection(String(c.id))}
                    className={[
                      "rounded-full px-4 py-1.5 text-sm font-medium transition-colors border",
                      coachSelection === String(c.id)
                        ? "bg-coral text-white border-coral shadow-sm"
                        : "border-line text-ink/60 hover:text-ink hover:bg-bone",
                    ].join(" ")}
                  >
                    {c.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCoachSelection("manual")}
                  className={[
                    "rounded-full px-4 py-1.5 text-sm font-medium transition-colors border",
                    coachSelection === "manual"
                      ? "bg-coral text-white border-coral shadow-sm"
                      : "border-line text-ink/60 hover:text-ink hover:bg-bone",
                  ].join(" ")}
                >
                  직접 입력
                </button>
              </div>
              {coachSelection === "manual" && (
                <input
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="이름 입력"
                  className="w-full max-w-xs mt-2 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                />
              )}
              {selectedCoach && (
                <div className="mt-3 pt-3 border-t border-line/50">
                  <div className="flex items-center gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => setYearMonth(addMonthsToKey(yearMonth, -12))}
                      aria-label="이전 연도"
                      className="rounded-full w-6 h-6 flex items-center justify-center border border-line text-ink/50 hover:bg-bone"
                    >
                      ‹
                    </button>
                    <span className="text-sm font-medium w-14 text-center">{yearMonth.slice(0, 4)}년</span>
                    <button
                      type="button"
                      onClick={() => setYearMonth(addMonthsToKey(yearMonth, 12))}
                      aria-label="다음 연도"
                      className="rounded-full w-6 h-6 flex items-center justify-center border border-line text-ink/50 hover:bg-bone"
                    >
                      ›
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                      const monthKey = `${yearMonth.slice(0, 4)}-${String(m).padStart(2, "0")}`;
                      const active = monthKey === yearMonth;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setYearMonth(monthKey)}
                          className={[
                            "rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors",
                            active
                              ? "bg-ink text-white border-ink"
                              : "border-line text-ink/60 hover:bg-bone",
                          ].join(" ")}
                        >
                          {m}월
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-ink/40 mt-1.5">
                    달을 클릭하면 그 달 급여로 바뀌어요. 자동으로 저장되니 따로 저장할 필요 없어요.
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-ink/50 mb-1">정산 기준월</label>
                <input
                  type="month"
                  value={yearMonth}
                  onChange={(e) => setYearMonth(e.target.value)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">고용형태</label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                >
                  {(Object.keys(EMPLOYMENT_TYPE_LABEL) as EmploymentType[]).map((type) => (
                    <option key={type} value={type}>
                      {EMPLOYMENT_TYPE_LABEL[type]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">입사일</label>
                <input
                  type="date"
                  value={hiredAt}
                  onChange={(e) => setHiredAt(e.target.value)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                />
              </div>
              {employmentType === "regular" && (
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={isTeamLead}
                      onChange={(e) => setIsTeamLead(e.target.checked)}
                    />
                    팀장
                  </label>
                </div>
              )}
              <div>
                <label className="block text-xs text-ink/50 mb-1">
                  1:1 수업 횟수 {loadingCounts && <span className="text-coral">불러오는 중…</span>}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={sessionCount1on1}
                  onChange={(e) => setSessionCount1on1(e.target.value)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                />
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">2:1 수업 횟수</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={sessionCount2on1}
                  onChange={(e) => setSessionCount2on1(e.target.value)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                />
              </div>
              <div className="col-span-full">
                <label className="block text-xs text-ink/50 mb-1">보수월액(4대보험 신고액, 선택)</label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={declaredMonthlyCompensation}
                      onChange={(e) => {
                        setDeclaredMonthlyCompensation(e.target.value);
                        setDeclaredCompMessage(null);
                      }}
                      placeholder="비워두면 당월 급여 기준으로 계산"
                      className="w-56 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                    />
                    <span className="text-sm text-ink/40 shrink-0">원</span>
                  </div>
                  {selectedCoach ? (
                    <button
                      type="button"
                      onClick={handleSaveDeclaredComp}
                      disabled={savingDeclaredComp}
                      className="shrink-0 rounded-full border border-coral/40 text-coral px-3 py-1.5 text-xs font-medium hover:bg-coral/10 transition disabled:opacity-50"
                    >
                      {savingDeclaredComp ? "저장 중..." : "직원 정보에 저장"}
                    </button>
                  ) : (
                    <span className="text-xs text-ink/40">
                      직원을 선택해야 저장할 수 있어요(선택 전엔 이 계산에만 임시로 반영돼요)
                    </span>
                  )}
                  {declaredCompMessage && <span className="text-xs text-sage">{declaredCompMessage}</span>}
                </div>
                <p className="text-[11px] text-ink/40 mt-1">
                  값을 입력하면 그 금액을 4대보험(국민연금·건강보험·고용보험) 산정 기준으로 그대로
                  쓰고, 비워두면 지금처럼 당월 급여 기준으로 계산해요.
                </p>
              </div>
              {isRegularPayScale(employmentType) && (
                <div className="col-span-full">
                  <label className="block text-xs text-ink/50 mb-1">
                    월 의무수업 고정(선택, 근속기간과 무관하게 적용)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        value={mandatorySessionsOverride}
                        onChange={(e) => {
                          setMandatorySessionsOverride(e.target.value);
                          setMandatorySessionsOverrideMessage(null);
                        }}
                        placeholder="비워두면 근속기간(3개월/6개월) 기준으로 자동 계산"
                        className="w-72 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                      />
                      <span className="text-sm text-ink/40 shrink-0">타임</span>
                    </div>
                    {selectedCoach ? (
                      <button
                        type="button"
                        onClick={handleSaveMandatorySessionsOverride}
                        disabled={savingMandatorySessionsOverride}
                        className="shrink-0 rounded-full border border-coral/40 text-coral px-3 py-1.5 text-xs font-medium hover:bg-coral/10 transition disabled:opacity-50"
                      >
                        {savingMandatorySessionsOverride ? "저장 중..." : "직원 정보에 저장"}
                      </button>
                    ) : (
                      <span className="text-xs text-ink/40">
                        직원을 선택해야 저장할 수 있어요(선택 전엔 이 계산에만 임시로 반영돼요)
                      </span>
                    )}
                    {mandatorySessionsOverrideMessage && (
                      <span className="text-xs text-sage">{mandatorySessionsOverrideMessage}</span>
                    )}
                  </div>
                  <p className="text-[11px] text-ink/40 mt-1">
                    값을 입력하면 입사 3개월/6개월 기준 자동 계산(70→65→60타임) 대신 이 횟수를
                    그대로 쓰고, 비워두면 근속기간 기준으로 자동 계산해요.
                  </p>
                </div>
              )}
              {isRegularPayScale(employmentType) && (
                <div className="col-span-full">
                  <label className="block text-xs text-ink/50 mb-1">
                    원천세(근로소득세+지방소득세, 선택)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={withholdingIncomeTax}
                      onChange={(e) => setWithholdingIncomeTax(e.target.value)}
                      placeholder="비워두면 0으로 계산"
                      className="w-56 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                    />
                    <span className="text-sm text-ink/40 shrink-0">원</span>
                  </div>
                  <p className="text-[11px] text-ink/40 mt-1">
                    국세청 홈택스 &ldquo;근로소득 간이세액표&rdquo;에서 이 달 급여·부양가족 수 기준으로 조회한
                    금액을 그대로 입력하세요(부양가족 수에 따라 달라져 자동 계산하지 않아요).
                    실지급액에서 차감돼요.
                  </p>
                </div>
              )}
              <div className="col-span-full">
                <label className="block text-xs text-ink/50 mb-1">
                  소개 결제 내역 (여러 건 추가 가능, 결제 금액의 5%가 인센티브예요
                  {selectedCoach && " — 삭제하기 전까지 계속 반영돼요"})
                </label>
                {selectedCoach ? (
                  <>
                    {loadingCoachReferralEntries ? (
                      <p className="text-xs text-ink/40">불러오는 중...</p>
                    ) : (
                      <div className="space-y-1.5 mb-2">
                        {coachReferralEntries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-wrap items-center gap-2 rounded-lg border border-line/60 bg-bone/30 px-3 py-2 text-sm"
                          >
                            <span className="flex-1 min-w-[8rem]">{entry.note || "(내용 없음)"}</span>
                            <span className="text-ink/60 shrink-0">
                              {entry.amount.toLocaleString("ko-KR")}원
                            </span>
                            <button
                              type="button"
                              onClick={() => removePersistedReferralEntry(entry.id)}
                              className="shrink-0 text-xs text-coral hover:opacity-70"
                            >
                              삭제
                            </button>
                          </div>
                        ))}
                        {coachReferralEntries.length === 0 && (
                          <p className="text-xs text-ink/40">등록된 소개 결제 내역이 없어요.</p>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={newReferralNote}
                        onChange={(e) => setNewReferralNote(e.target.value)}
                        placeholder="내용 (예: 김철수 소개)"
                        className="flex-1 min-w-[10rem] rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                      />
                      <input
                        type="number"
                        inputMode="numeric"
                        value={newReferralAmount}
                        onChange={(e) => setNewReferralAmount(e.target.value)}
                        placeholder="결제 금액"
                        className="w-32 shrink-0 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                      />
                      <button
                        type="button"
                        onClick={addPersistedReferralEntry}
                        disabled={addingReferralEntry}
                        className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs hover:border-coral/40 transition disabled:opacity-50"
                      >
                        + 추가
                      </button>
                    </div>
                    {referralEntryError && (
                      <p className="text-xs text-coral mt-1">{referralEntryError}</p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="space-y-2">
                      {referralEntries.map((entry, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <input
                            value={entry.note}
                            onChange={(e) => updateReferralEntry(i, { note: e.target.value })}
                            placeholder="내용 (예: 김철수 소개)"
                            className="flex-1 min-w-[10rem] rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                          />
                          <input
                            type="number"
                            inputMode="numeric"
                            value={entry.amount}
                            onChange={(e) => updateReferralEntry(i, { amount: e.target.value })}
                            placeholder="결제 금액"
                            className="w-32 shrink-0 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                          />
                          <button
                            type="button"
                            onClick={() => removeReferralEntry(i)}
                            disabled={referralEntries.length === 1}
                            className="shrink-0 text-xs text-coral hover:opacity-70 disabled:opacity-30"
                          >
                            삭제
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={addReferralEntry}
                      className="mt-2 text-xs text-ink/50 hover:text-coral"
                    >
                      + 줄 추가
                    </button>
                    <p className="text-[11px] text-ink/40 mt-1">
                      직접 입력(코치 미등록) 모드라 이번 계산에만 쓰이고 따로 저장되지 않아요.
                    </p>
                  </>
                )}
                {referralSupplyAmount > 0 && (
                  <p className="text-xs text-ink/40 mt-1">
                    결제 금액 합계 {referralSupplyAmount.toLocaleString("ko-KR")}원
                  </p>
                )}
              </div>
              <div className="col-span-full">
                <label className="block text-xs text-ink/50 mb-1">
                  초과 수업 안분 방식 (1:1·2:1 혼합 시)
                </label>
                <select
                  value={allocationOrder}
                  onChange={(e) => setAllocationOrder(e.target.value as AllocationOrder)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                >
                  {ALLOCATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {selectedCoach && (
            <PreviousMonthSummary
              coachId={selectedCoach.id}
              coachName={selectedCoach.name}
              employmentType={employmentType}
              hiredAt={hiredAt}
              isTeamLead={isTeamLead}
              currentYearMonth={yearMonth}
              insuranceRates={insuranceRates}
              referralSupplyAmount={referralSupplyAmount}
              referralEntries={coachReferralEntries.map((e) => ({ note: e.note, amount: e.amount }))}
              declaredMonthlyCompensation={declaredMonthlyCompensationValue}
              mandatorySessionsOverride={mandatorySessionsOverrideValue}
            />
          )}

          <PayrollResultCards
            employeeName={employeeName || "이름 미입력"}
            yearMonth={yearMonth}
            result={result}
            comparisonResult={comparisonResult}
            comparisonEmploymentType={comparisonEmploymentType}
            tenureSimulations={tenureSimulations}
          />

          <div className="no-print flex items-center gap-3 flex-wrap">
            {selectedCoach ? (
              <span className="text-sm text-ink/50">
                {autoSaveStatus === "saving" && "자동 저장 중..."}
                {autoSaveStatus === "saved" && "자동 저장됨 — '월별 이력'에서 확인할 수 있어요."}
                {autoSaveStatus === "error" && (
                  <span className="text-coral">자동 저장에 실패했어요. 잠시 후 다시 시도해요.</span>
                )}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-full bg-coral text-white px-5 py-2.5 text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
              >
                {saving ? "저장 중..." : "이 결과 저장"}
              </button>
            )}
            <PrintButton />
            {saveMessage && <span className="text-sm text-sage">{saveMessage}</span>}
            {error && <span className="text-sm text-coral">{error}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
