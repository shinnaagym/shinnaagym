"use client";

import { memo, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ASSESSMENT_REGIONS,
  FUNCTIONAL_TESTS,
  MMT_STRENGTH_OPTIONS,
  NRS_PAIN_OPTIONS,
  type FunctionalTestKey,
  type MovementDef,
} from "@/lib/assessment-movements";
import {
  ODI_ITEMS,
  NDI_ITEMS,
  QUICKDASH_ITEMS,
  KOOS12_ITEMS,
  FAAM_ADL_ITEMS,
  FAAM_SPORTS_ITEMS,
  STARTBACK_ITEMS,
  computeOdiNdiScore,
  computeQuickDashScore,
  computeKoos12Score,
  computeFaamScore,
  computeStartBackScore,
} from "@/lib/prom-instruments";
import { Accordion, PromAccordion } from "@/app/components/PromAccordion";
import {
  criterionIcon,
  odiCriterion,
  ndiCriterion,
  quickdashCriterion,
  koos12Criterion,
  faamAdlCriterion,
  faamSportsCriterion,
  startbackCriterion,
  type Criterion,
} from "@/lib/performance-criteria";
import {
  PainTriggerRow,
  ExercisePerformanceRow,
  CustomFunctionalTestRow,
  inputClass,
  type PainTriggerFormEntry,
} from "@/app/components/AssessmentEntryRows";
import { InbodyChart } from "@/app/components/InbodyChart";
import { useDraftAutosave, usePendingDraft, clearDraft } from "@/lib/use-draft-autosave";
import { DraftRestoreBanner } from "@/app/components/DraftRestoreBanner";
import type {
  AssessmentMovements,
  CustomFunctionalTestEntry,
  ExercisePerformanceEntry,
  PainTriggerEntry,
  PtLogRow,
} from "@/lib/db";

interface MovementEntry {
  romPassive: string;
  romActive: string;
  strength: string;
  compensation: string;
  painPassive: string;
  painActive: string;
}

const EMPTY_ENTRY: MovementEntry = {
  romPassive: "",
  romActive: "",
  strength: "",
  compensation: "",
  painPassive: "",
  painActive: "",
};

const EMPTY_FUNCTIONAL_NOTES: Record<FunctionalTestKey, string> = {
  core: "",
  squat: "",
  overheadSquat: "",
  pushup: "",
  hipHinge: "",
  balance: "",
  ybt: "",
};

/** 로컬 임시저장용 — 접기/펼치기 같은 UI 상태(openRegions 등)는 제외하고,
    서버에 실제로 저장되는 값만 모은다. */
interface AssessmentDraftData {
  evaluatorName: string;
  evaluatedAt: string;
  movements: Record<string, MovementEntry>;
  functionalNotes: Record<FunctionalTestKey, string>;
  painTriggers: PainTriggerFormEntry[];
  exercisePerformance: ExercisePerformanceEntry[];
  customFunctionalTests: CustomFunctionalTestEntry[];
  odiAnswers: Record<string, number>;
  ndiAnswers: Record<string, number>;
  quickdashAnswers: Record<string, number>;
  koos12Answers: Record<string, number>;
  faamAdlAnswers: Record<string, number>;
  faamSportsAnswers: Record<string, number>;
  functionalTestPainFree: Record<string, boolean>;
  hopTestLsi: number | null;
  cmjLsi: number | null;
  hamstringLsi: number | null;
  asymptomaticLoadingWeeks: number | null;
  startbackAnswers: Record<string, number>;
}

// YBT(Y-Balance Test)는 다른 기능적 검사와 달리 자유 서술이 아니라 지지하는
// 다리(좌/우)별로 방향별 도달 거리(cm) 3개씩, 총 6개를 기록한다(검사 자체가
// 한쪽 다리로 서서 반대쪽 다리를 뻗는 방식이라 좌우를 따로 재야 의미가 있다).
// 저장 컬럼은 다른 검사와 똑같이 TEXT 하나뿐이라(ybt_note), 이 포맷 문자열로
// 변환해 저장하고 수정 시 다시 숫자 6개로 되짚어 읽는다.
interface YbtSideValues {
  posterior: string;
  diagonal: string;
  lateral: string;
}

const EMPTY_YBT_SIDE: YbtSideValues = { posterior: "", diagonal: "", lateral: "" };

const YBT_NOTE_PATTERN =
  /^좌측 - 뒤쪽\s*(.*?)cm\s*·\s*대각선\s*(.*?)cm\s*·\s*옆쪽\s*(.*?)cm\s*\/\s*우측 - 뒤쪽\s*(.*?)cm\s*·\s*대각선\s*(.*?)cm\s*·\s*옆쪽\s*(.*?)cm$/;

function parseYbtNote(note: string): { left: YbtSideValues; right: YbtSideValues } {
  const match = note.match(YBT_NOTE_PATTERN);
  if (!match) return { left: EMPTY_YBT_SIDE, right: EMPTY_YBT_SIDE };
  return {
    left: { posterior: match[1], diagonal: match[2], lateral: match[3] },
    right: { posterior: match[4], diagonal: match[5], lateral: match[6] },
  };
}

function formatYbtNote(left: YbtSideValues, right: YbtSideValues): string {
  const allEmpty = [left.posterior, left.diagonal, left.lateral, right.posterior, right.diagonal, right.lateral].every(
    (v) => !v.trim(),
  );
  if (allEmpty) return "";
  return (
    `좌측 - 뒤쪽 ${left.posterior}cm · 대각선 ${left.diagonal}cm · 옆쪽 ${left.lateral}cm` +
    ` / 우측 - 뒤쪽 ${right.posterior}cm · 대각선 ${right.diagonal}cm · 옆쪽 ${right.lateral}cm`
  );
}

function YbtSideInputs({
  label,
  values,
  onChange,
}: {
  label: string;
  values: YbtSideValues;
  onChange: (patch: Partial<YbtSideValues>) => void;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-ink/60 mb-1">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-ink/50">
          뒤쪽(cm)
          <input
            value={values.posterior}
            onChange={(e) => onChange({ posterior: e.target.value })}
            placeholder="예: 62"
            className="mt-1 w-full rounded-lg border border-line px-2.5 py-1.5 text-sm outline-none focus:border-coral"
          />
        </label>
        <label className="text-xs text-ink/50">
          대각선(cm)
          <input
            value={values.diagonal}
            onChange={(e) => onChange({ diagonal: e.target.value })}
            placeholder="예: 58"
            className="mt-1 w-full rounded-lg border border-line px-2.5 py-1.5 text-sm outline-none focus:border-coral"
          />
        </label>
        <label className="text-xs text-ink/50">
          옆쪽(cm)
          <input
            value={values.lateral}
            onChange={(e) => onChange({ lateral: e.target.value })}
            placeholder="예: 55"
            className="mt-1 w-full rounded-lg border border-line px-2.5 py-1.5 text-sm outline-none focus:border-coral"
          />
        </label>
      </div>
    </div>
  );
}

function YbtDirectionInputs({
  note,
  onChange,
}: {
  note: string;
  onChange: (note: string) => void;
}) {
  const { left, right } = parseYbtNote(note);

  return (
    <div className="space-y-3">
      <YbtSideInputs
        label="좌측"
        values={left}
        onChange={(patch) => onChange(formatYbtNote({ ...left, ...patch }, right))}
      />
      <YbtSideInputs
        label="우측"
        values={right}
        onChange={(patch) => onChange(formatYbtNote(left, { ...right, ...patch }))}
      />
    </div>
  );
}

const BALANCE_UNSTABLE_OPTIONS = [
  { value: "right", label: "오른쪽" },
  { value: "left", label: "왼쪽" },
] as const;

// YBT와 같은 방식 — "밸런스(한 발 서기)"는 별도 컬럼 없이 기존 balance_note
// 안에 "[불안정: 오른쪽, 왼쪽] " 접두사로 구조화된 값을 함께 넣어둔다.
const BALANCE_NOTE_PATTERN = /^\[불안정: ([^\]]*)\]\s*/;

function parseBalanceNote(note: string): { unstableSides: string[]; text: string } {
  const match = note.match(BALANCE_NOTE_PATTERN);
  if (!match) return { unstableSides: [], text: note };
  const labels = match[1]
    ? match[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const sides = BALANCE_UNSTABLE_OPTIONS.filter((o) => labels.includes(o.label)).map((o) => o.value);
  return { unstableSides: sides, text: note.slice(match[0].length) };
}

function formatBalanceNote(unstableSides: string[], text: string): string {
  if (unstableSides.length === 0) return text;
  const labels = BALANCE_UNSTABLE_OPTIONS.filter((o) => unstableSides.includes(o.value)).map((o) => o.label);
  return `[불안정: ${labels.join(", ")}] ${text}`;
}

function BalanceInstabilityInputs({
  note,
  onChange,
}: {
  note: string;
  onChange: (note: string) => void;
}) {
  const { unstableSides, text } = parseBalanceNote(note);

  function toggleSide(value: string) {
    const next = unstableSides.includes(value)
      ? unstableSides.filter((v) => v !== value)
      : [...unstableSides, value];
    onChange(formatBalanceNote(next, text));
  }

  return (
    <div className="space-y-2">
      <div>
        <p className="text-xs text-ink/50 mb-1">불안정</p>
        <div className="flex flex-wrap gap-1.5">
          {BALANCE_UNSTABLE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggleSide(opt.value)}
              className={[
                "rounded-full px-3 py-1.5 text-xs font-medium transition border",
                unstableSides.includes(opt.value)
                  ? "bg-coral text-white border-coral"
                  : "border-line text-ink/60 hover:bg-bone",
              ].join(" ")}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <textarea
        value={text}
        onChange={(e) => onChange(formatBalanceNote(unstableSides, e.target.value))}
        rows={2}
        placeholder="관찰 소견"
        className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral resize-none"
      />
    </div>
  );
}

const MovementRow = memo(function MovementRow({
  movement,
  entry,
  onChange,
}: {
  movement: MovementDef;
  entry: MovementEntry;
  onChange: (id: string, patch: Partial<MovementEntry>) => void;
}) {
  return (
    <div className="border-t border-line/50 px-3 py-3 sm:grid sm:grid-cols-[1fr_0.55fr_0.55fr_88px_150px_1.1fr] sm:items-center sm:gap-2 sm:py-2">
      <p className="text-sm font-medium mb-2 sm:mb-0">
        {movement.ko} <span className="text-xs text-ink/40">({movement.en})</span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:contents">
        <input
          value={entry.romPassive}
          onChange={(e) => onChange(movement.id, { romPassive: e.target.value })}
          placeholder="가동범위(수동)"
          className={inputClass()}
        />
        <input
          value={entry.romActive}
          onChange={(e) => onChange(movement.id, { romActive: e.target.value })}
          placeholder="가동범위(능동)"
          className={inputClass()}
        />
      </div>
      <select
        value={entry.strength}
        onChange={(e) => onChange(movement.id, { strength: e.target.value })}
        className={inputClass() + " bg-white mt-2 sm:mt-0"}
      >
        <option value="">근력</option>
        {MMT_STRENGTH_OPTIONS.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      <div className="flex flex-col gap-1 mt-2 sm:mt-0">
        <label className="flex items-center gap-1 text-xs text-ink/60">
          <input
            type="checkbox"
            checked={entry.painPassive !== ""}
            onChange={(e) =>
              onChange(movement.id, { painPassive: e.target.checked ? entry.painPassive || "5" : "" })
            }
          />
          수동
          {entry.painPassive !== "" && (
            <select
              value={entry.painPassive}
              onChange={(e) => onChange(movement.id, { painPassive: e.target.value })}
              className="rounded-lg border border-line bg-white px-1.5 py-1 text-xs outline-none focus:border-coral"
            >
              {NRS_PAIN_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </label>
        <label className="flex items-center gap-1 text-xs text-ink/60">
          <input
            type="checkbox"
            checked={entry.painActive !== ""}
            onChange={(e) =>
              onChange(movement.id, { painActive: e.target.checked ? entry.painActive || "5" : "" })
            }
          />
          능동
          {entry.painActive !== "" && (
            <select
              value={entry.painActive}
              onChange={(e) => onChange(movement.id, { painActive: e.target.value })}
              className="rounded-lg border border-line bg-white px-1.5 py-1 text-xs outline-none focus:border-coral"
            >
              {NRS_PAIN_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </label>
      </div>
      <input
        value={entry.compensation}
        onChange={(e) => onChange(movement.id, { compensation: e.target.value })}
        placeholder="보상패턴 및 특이사항"
        className={inputClass() + " mt-2 sm:mt-0"}
      />
    </div>
  );
});

export interface AssessmentInitialData {
  evaluatorName: string;
  evaluatedAt: string;
  movements: AssessmentMovements;
  coreNote: string;
  squatNote: string;
  overheadSquatNote: string;
  pushupNote: string;
  hipHingeNote: string;
  balanceNote: string;
  ybtNote: string;
  customFunctionalTests: CustomFunctionalTestEntry[];
  painTriggers: PainTriggerEntry[];
  exercisePerformance: ExercisePerformanceEntry[];
  odiAnswers: Record<string, number>;
  ndiAnswers: Record<string, number>;
  quickdashAnswers: Record<string, number>;
  koos12Answers: Record<string, number>;
  faamAdlAnswers: Record<string, number>;
  faamSportsAnswers: Record<string, number>;
  functionalTestPainFree: Record<string, boolean>;
  hopTestLsi: number | null;
  cmjLsi: number | null;
  hamstringLsi: number | null;
  asymptomaticLoadingWeeks: number | null;
  startbackAnswers: Record<string, number>;
}

export function AssessmentForm({
  memberId,
  memberName,
  pastPainTriggerNotes,
  pastExercises,
  ptLogs = [],
  assessmentId,
  initialData,
}: {
  memberId: number;
  memberName: string;
  pastPainTriggerNotes: string[];
  pastExercises: string[];
  /** 인바디 그래프·빠른 기록 추가에 쓴다. PT 일지에 함께 기록된 체성분 값을
      그대로 보여준다(평가지 자체에는 인바디 컬럼이 없음). */
  ptLogs?: PtLogRow[];
  assessmentId?: number;
  initialData?: AssessmentInitialData;
}) {
  const router = useRouter();
  const isEditing = assessmentId != null;
  const [evaluatorName, setEvaluatorName] = useState(initialData?.evaluatorName ?? "");
  const [evaluatedAt, setEvaluatedAt] = useState(
    () => initialData?.evaluatedAt || new Date().toISOString().slice(0, 10),
  );
  const [movements, setMovements] = useState<Record<string, MovementEntry>>(
    () => initialData?.movements ?? {},
  );
  const [openRegions, setOpenRegions] = useState<Set<string>>(() => new Set());
  const [functionalOpen, setFunctionalOpen] = useState(false);
  const [functionalNotes, setFunctionalNotes] = useState<Record<FunctionalTestKey, string>>(
    () =>
      initialData
        ? {
            core: initialData.coreNote,
            squat: initialData.squatNote,
            overheadSquat: initialData.overheadSquatNote,
            pushup: initialData.pushupNote,
            hipHinge: initialData.hipHingeNote,
            balance: initialData.balanceNote,
            ybt: initialData.ybtNote,
          }
        : EMPTY_FUNCTIONAL_NOTES,
  );
  const [painTriggers, setPainTriggers] = useState<PainTriggerFormEntry[]>(
    () =>
      initialData && initialData.painTriggers.length > 0
        ? initialData.painTriggers
        : [{ note: "", painScale: null }],
  );
  const [exercisePerformance, setExercisePerformance] = useState<ExercisePerformanceEntry[]>(
    () =>
      initialData && initialData.exercisePerformance.length > 0
        ? initialData.exercisePerformance
        : [{ exercise: "", note: "", weight: null, reps: null, rpe: null }],
  );
  const [customFunctionalTests, setCustomFunctionalTests] = useState<CustomFunctionalTestEntry[]>(
    () =>
      initialData && initialData.customFunctionalTests.length > 0
        ? initialData.customFunctionalTests
        : [{ title: "", note: "" }],
  );
  const [odiAnswers, setOdiAnswers] = useState<Record<string, number>>(
    () => initialData?.odiAnswers ?? {},
  );
  const [ndiAnswers, setNdiAnswers] = useState<Record<string, number>>(
    () => initialData?.ndiAnswers ?? {},
  );
  const [quickdashAnswers, setQuickdashAnswers] = useState<Record<string, number>>(
    () => initialData?.quickdashAnswers ?? {},
  );
  const [koos12Answers, setKoos12Answers] = useState<Record<string, number>>(
    () => initialData?.koos12Answers ?? {},
  );
  const [faamAdlAnswers, setFaamAdlAnswers] = useState<Record<string, number>>(
    () => initialData?.faamAdlAnswers ?? {},
  );
  const [faamSportsAnswers, setFaamSportsAnswers] = useState<Record<string, number>>(
    () => initialData?.faamSportsAnswers ?? {},
  );
  const [functionalTestPainFree, setFunctionalTestPainFree] = useState<Record<string, boolean>>(
    () => initialData?.functionalTestPainFree ?? {},
  );
  const [hopTestLsi, setHopTestLsi] = useState<number | null>(initialData?.hopTestLsi ?? null);
  const [cmjLsi, setCmjLsi] = useState<number | null>(initialData?.cmjLsi ?? null);
  const [hamstringLsi, setHamstringLsi] = useState<number | null>(initialData?.hamstringLsi ?? null);
  const [asymptomaticLoadingWeeks, setAsymptomaticLoadingWeeks] = useState<number | null>(
    initialData?.asymptomaticLoadingWeeks ?? null,
  );
  const [startbackAnswers, setStartbackAnswers] = useState<Record<string, number>>(
    () => initialData?.startbackAnswers ?? {},
  );
  const [openExtra, setOpenExtra] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const draftKey = `shinna-draft:assessment:${memberId}:${assessmentId ?? "new"}`;
  const draftSnapshot: AssessmentDraftData = {
    evaluatorName,
    evaluatedAt,
    movements,
    functionalNotes,
    painTriggers,
    exercisePerformance,
    customFunctionalTests,
    odiAnswers,
    ndiAnswers,
    quickdashAnswers,
    koos12Answers,
    faamAdlAnswers,
    faamSportsAnswers,
    functionalTestPainFree,
    hopTestLsi,
    cmjLsi,
    hamstringLsi,
    asymptomaticLoadingWeeks,
    startbackAnswers,
  };
  const { pendingDraft, resolved: draftResolved, resolve: resolveDraft, discard: discardDraft } =
    usePendingDraft<AssessmentDraftData>(draftKey);
  useDraftAutosave(draftKey, draftSnapshot, draftResolved);

  function restoreDraft() {
    if (!pendingDraft) return;
    setEvaluatorName(pendingDraft.evaluatorName);
    setEvaluatedAt(pendingDraft.evaluatedAt);
    setMovements(pendingDraft.movements);
    setFunctionalNotes(pendingDraft.functionalNotes);
    setPainTriggers(pendingDraft.painTriggers);
    setExercisePerformance(pendingDraft.exercisePerformance);
    setCustomFunctionalTests(pendingDraft.customFunctionalTests);
    setOdiAnswers(pendingDraft.odiAnswers);
    setNdiAnswers(pendingDraft.ndiAnswers);
    setQuickdashAnswers(pendingDraft.quickdashAnswers);
    setKoos12Answers(pendingDraft.koos12Answers);
    setFaamAdlAnswers(pendingDraft.faamAdlAnswers);
    setFaamSportsAnswers(pendingDraft.faamSportsAnswers);
    setFunctionalTestPainFree(pendingDraft.functionalTestPainFree);
    setHopTestLsi(pendingDraft.hopTestLsi);
    setCmjLsi(pendingDraft.cmjLsi);
    setHamstringLsi(pendingDraft.hamstringLsi);
    setAsymptomaticLoadingWeeks(pendingDraft.asymptomaticLoadingWeeks);
    setStartbackAnswers(pendingDraft.startbackAnswers);
    resolveDraft();
  }

  const toggleExtra = useCallback((key: string) => {
    setOpenExtra((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const setOdiAnswer = useCallback(
    (key: string, v: number) => setOdiAnswers((prev) => ({ ...prev, [key]: v })),
    [],
  );
  const setNdiAnswer = useCallback(
    (key: string, v: number) => setNdiAnswers((prev) => ({ ...prev, [key]: v })),
    [],
  );
  const setQuickdashAnswer = useCallback(
    (key: string, v: number) => setQuickdashAnswers((prev) => ({ ...prev, [key]: v })),
    [],
  );
  const setKoos12Answer = useCallback(
    (key: string, v: number) => setKoos12Answers((prev) => ({ ...prev, [key]: v })),
    [],
  );
  const setFaamAdlAnswer = useCallback(
    (key: string, v: number) => setFaamAdlAnswers((prev) => ({ ...prev, [key]: v })),
    [],
  );
  const setFaamSportsAnswer = useCallback(
    (key: string, v: number) => setFaamSportsAnswers((prev) => ({ ...prev, [key]: v })),
    [],
  );
  const setStartbackAnswer = useCallback(
    (key: string, v: number) => setStartbackAnswers((prev) => ({ ...prev, [key]: v })),
    [],
  );

  const odiScore = computeOdiNdiScore(odiAnswers);
  const ndiScore = computeOdiNdiScore(ndiAnswers);
  const quickdashScore = computeQuickDashScore(quickdashAnswers);
  const koos12Score = computeKoos12Score(koos12Answers);
  const faamAdlScore = computeFaamScore(faamAdlAnswers);
  const faamSportsScore = computeFaamScore(faamSportsAnswers);
  const startBackScore = computeStartBackScore(startbackAnswers);

  const functionalTestsAllPainFree = FUNCTIONAL_TESTS.every((t) => functionalTestPainFree[t.key]);
  const functionalTestsPainFreeCount = FUNCTIONAL_TESTS.filter((t) => functionalTestPainFree[t.key]).length;

  const performanceCriteria: Criterion[] = [
    odiCriterion(odiScore),
    ndiCriterion(ndiScore),
    quickdashCriterion(quickdashScore),
    koos12Criterion(koos12Score),
    faamAdlCriterion(faamAdlScore),
    faamSportsCriterion(faamSportsScore),
    startbackCriterion(startBackScore),
    {
      label: `기능적 움직임 검사 ${FUNCTIONAL_TESTS.length}개 모두 무통`,
      value: `${functionalTestsPainFreeCount}/${FUNCTIONAL_TESTS.length}`,
      status: functionalTestsPainFreeCount === 0 ? "unknown" : functionalTestsAllPainFree ? "pass" : "fail",
    },
    {
      label: "홉 테스트 LSI ≥ 90%",
      value: hopTestLsi == null ? "미입력" : `${hopTestLsi}%`,
      status: hopTestLsi == null ? "unknown" : hopTestLsi >= 90 ? "pass" : "fail",
    },
    {
      label: "CMJ(수직 점프) LSI ≥ 90%",
      value: cmjLsi == null ? "미입력" : `${cmjLsi}%`,
      status: cmjLsi == null ? "unknown" : cmjLsi >= 90 ? "pass" : "fail",
    },
    {
      label: "햄스트링 근력 LSI ≥ 90%",
      value: hamstringLsi == null ? "미입력" : `${hamstringLsi}%`,
      status: hamstringLsi == null ? "unknown" : hamstringLsi >= 90 ? "pass" : "fail",
    },
    {
      label: "무증상 점진 부하 유지 ≥ 4주",
      value: asymptomaticLoadingWeeks == null ? "미입력" : `${asymptomaticLoadingWeeks}주`,
      status:
        asymptomaticLoadingWeeks == null ? "unknown" : asymptomaticLoadingWeeks >= 4 ? "pass" : "fail",
    },
  ];
  const failedCriteria = performanceCriteria.filter((c) => c.status === "fail").length;
  const unknownCriteria = performanceCriteria.filter((c) => c.status === "unknown").length;
  const passedCriteria = performanceCriteria.length - failedCriteria - unknownCriteria;

  const toggleRegion = useCallback((key: string) => {
    setOpenRegions((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const updateMovement = useCallback((id: string, patch: Partial<MovementEntry>) => {
    setMovements((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_ENTRY), ...patch } }));
  }, []);

  const updatePainTrigger = useCallback((index: number, patch: Partial<PainTriggerFormEntry>) => {
    setPainTriggers((prev) => prev.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  }, []);

  function addPainTrigger() {
    setPainTriggers((prev) => [...prev, { note: "", painScale: null }]);
  }

  const removePainTrigger = useCallback((index: number) => {
    setPainTriggers((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const updateExercisePerformance = useCallback(
    (index: number, patch: Partial<ExercisePerformanceEntry>) => {
      setExercisePerformance((prev) => prev.map((e, i) => (i === index ? { ...e, ...patch } : e)));
    },
    [],
  );

  function addExercisePerformance() {
    setExercisePerformance((prev) => [
      ...prev,
      { exercise: "", note: "", weight: null, reps: null, rpe: null },
    ]);
  }

  const removeExercisePerformance = useCallback((index: number) => {
    setExercisePerformance((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const updateCustomFunctionalTest = useCallback(
    (index: number, patch: Partial<CustomFunctionalTestEntry>) => {
      setCustomFunctionalTests((prev) => prev.map((e, i) => (i === index ? { ...e, ...patch } : e)));
    },
    [],
  );

  function addCustomFunctionalTest() {
    setCustomFunctionalTests((prev) => [...prev, { title: "", note: "" }]);
  }

  const removeCustomFunctionalTest = useCallback((index: number) => {
    setCustomFunctionalTests((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const PROM_KEYS = ["odi", "ndi", "quickdash", "koos12", "faamAdl", "faamSports", "startback", "fitness"];

  function expandAll() {
    setOpenRegions(new Set(ASSESSMENT_REGIONS.map((r) => r.key)));
    setFunctionalOpen(true);
    setOpenExtra(new Set(PROM_KEYS));
  }

  function collapseAll() {
    setOpenRegions(new Set());
    setFunctionalOpen(false);
    setOpenExtra(new Set());
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    try {
      const url = isEditing
        ? `/api/admin/members/${memberId}/assessments/${assessmentId}`
        : `/api/admin/members/${memberId}/assessments`;
      const res = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluatorName,
          evaluatedAt,
          movements,
          coreNote: functionalNotes.core,
          squatNote: functionalNotes.squat,
          overheadSquatNote: functionalNotes.overheadSquat,
          pushupNote: functionalNotes.pushup,
          hipHingeNote: functionalNotes.hipHinge,
          balanceNote: functionalNotes.balance,
          ybtNote: functionalNotes.ybt,
          customFunctionalTests,
          painTriggers,
          exercisePerformance,
          odiAnswers,
          ndiAnswers,
          quickdashAnswers,
          koos12Answers,
          faamAdlAnswers,
          faamSportsAnswers,
          functionalTestPainFree,
          hopTestLsi,
          cmjLsi,
          hamstringLsi,
          asymptomaticLoadingWeeks,
          startbackAnswers,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "저장에 실패했어요.");
        return;
      }
      clearDraft(draftKey);
      router.push(
        isEditing
          ? `/admin/members/${memberId}/assessment/${assessmentId}`
          : `/admin/members/${memberId}/assessment`,
      );
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between mb-6 no-print">
        <div>
          <p className="text-sm tracking-[0.2em] text-coral uppercase mb-1">Assessment</p>
          <h1 className="font-display text-2xl">{isEditing ? "신체 평가지 수정" : "신체 평가지 작성"}</h1>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/admin/members/${memberId}/intake?from=${encodeURIComponent(
              isEditing
                ? `/admin/members/${memberId}/assessment/${assessmentId}/edit`
                : `/admin/members/${memberId}/assessment/new`,
            )}`}
            className="rounded-full border border-line px-3 py-1.5 text-xs hover:bg-bone transition"
          >
            초진 문진표
          </Link>
          <button
            type="button"
            onClick={expandAll}
            className="rounded-full border border-line px-3 py-1.5 text-xs hover:bg-bone transition"
          >
            전체 펼치기
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="rounded-full border border-line px-3 py-1.5 text-xs hover:bg-bone transition"
          >
            전체 접기
          </button>
        </div>
      </div>

      {pendingDraft && <DraftRestoreBanner onRestore={restoreDraft} onDiscard={discardDraft} />}

      <div className="rounded-2xl border border-line bg-white px-5 py-4 mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <p className="text-xs text-ink/40 mb-1">회원 이름</p>
          <p className="font-medium">{memberName}</p>
        </div>
        <div>
          <label className="block text-xs text-ink/40 mb-1">평가일자</label>
          <input
            type="date"
            value={evaluatedAt}
            onChange={(e) => setEvaluatedAt(e.target.value)}
            className={inputClass()}
          />
        </div>
        <div>
          <label className="block text-xs text-ink/40 mb-1">담당 트레이너</label>
          <input
            value={evaluatorName}
            onChange={(e) => setEvaluatorName(e.target.value)}
            placeholder="이름 입력"
            className={inputClass()}
          />
        </div>
      </div>

      {ASSESSMENT_REGIONS.map((region) => (
        <Accordion
          key={region.key}
          label={region.label}
          isOpen={openRegions.has(region.key)}
          onToggle={() => toggleRegion(region.key)}
        >
          <div className="hidden sm:grid sm:grid-cols-[1fr_0.55fr_0.55fr_88px_150px_1.1fr] sm:gap-2 px-3 py-2 text-xs text-ink/40 border-t border-line/50 bg-bone/30">
            <span>동작</span>
            <span>가동범위(수동)</span>
            <span>가동범위(능동)</span>
            <span>근력</span>
            <span>통증척도</span>
            <span>보상패턴 및 특이사항</span>
          </div>
          {region.movements.map((movement) => (
            <MovementRow
              key={movement.id}
              movement={movement}
              entry={movements[movement.id] ?? EMPTY_ENTRY}
              onChange={updateMovement}
            />
          ))}
        </Accordion>
      ))}

      <Accordion
        label="기능적 움직임 검사"
        isOpen={functionalOpen}
        onToggle={() => setFunctionalOpen((v) => !v)}
      >
        <div className="divide-y divide-line/50">
          {FUNCTIONAL_TESTS.map((test) => (
            <div key={test.key} className="px-4 py-3">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-medium">{test.label}</label>
                <label className="flex items-center gap-1.5 text-xs text-ink/60">
                  <input
                    type="checkbox"
                    checked={functionalTestPainFree[test.key] ?? false}
                    onChange={(e) =>
                      setFunctionalTestPainFree((prev) => ({ ...prev, [test.key]: e.target.checked }))
                    }
                  />
                  무통
                </label>
              </div>
              {test.key === "ybt" ? (
                <YbtDirectionInputs
                  note={functionalNotes.ybt}
                  onChange={(note) => setFunctionalNotes((prev) => ({ ...prev, ybt: note }))}
                />
              ) : test.key === "balance" ? (
                <BalanceInstabilityInputs
                  note={functionalNotes.balance}
                  onChange={(note) => setFunctionalNotes((prev) => ({ ...prev, balance: note }))}
                />
              ) : (
                <textarea
                  value={functionalNotes[test.key]}
                  onChange={(e) =>
                    setFunctionalNotes((prev) => ({ ...prev, [test.key]: e.target.value }))
                  }
                  rows={2}
                  placeholder="관찰 소견"
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral resize-none"
                />
              )}
            </div>
          ))}
        </div>
        <div className="px-4 py-3 border-t border-line/50">
          <p className="text-xs text-ink/50 mb-3">
            위 항목에 없는 다른 검사를 했다면 추가해주세요. 여러 개면 하나씩 추가할 수 있어요.
          </p>
          {customFunctionalTests.map((entry, i) => (
            <CustomFunctionalTestRow
              key={i}
              index={i}
              entry={entry}
              onChange={updateCustomFunctionalTest}
              onRemove={removeCustomFunctionalTest}
            />
          ))}
          <button
            type="button"
            onClick={addCustomFunctionalTest}
            className="rounded-full border border-coral text-coral px-4 py-2 text-sm font-medium hover:bg-coral/5 transition"
          >
            + 검사 추가
          </button>
        </div>
      </Accordion>

      <InbodyChart ptLogs={ptLogs} memberId={memberId} />

      <div className="rounded-2xl border border-line bg-white px-5 py-5 mt-3 mb-8">
        <h2 className="font-display text-lg mb-3">통증 유발 동작</h2>
        <p className="text-xs text-ink/50 mb-3">
          회원마다 다른 동작(통증 나타나는 동작)이 여러 개면 하나씩 추가해주세요.
        </p>
        {painTriggers.map((entry, i) => (
          <PainTriggerRow
            key={i}
            index={i}
            entry={entry}
            pastNotes={pastPainTriggerNotes}
            onChange={updatePainTrigger}
            onRemove={removePainTrigger}
          />
        ))}
        <button
          type="button"
          onClick={addPainTrigger}
          className="rounded-full border border-coral text-coral px-4 py-2 text-sm font-medium hover:bg-coral/5 transition"
        >
          + 통증 유발 동작 추가
        </button>
      </div>

      <div className="rounded-2xl border border-line bg-white px-5 py-5 mt-3 mb-8">
        <h2 className="font-display text-lg mb-3">운동 수행능력 평가</h2>
        <p className="text-xs text-ink/50 mb-3">
          운동별로 현재 수행 가능한 수준을 기록해주세요. 여러 개면 하나씩 추가해주세요.
        </p>
        {exercisePerformance.map((entry, i) => (
          <ExercisePerformanceRow
            key={i}
            index={i}
            entry={entry}
            pastExercises={pastExercises}
            onChange={updateExercisePerformance}
            onRemove={removeExercisePerformance}
          />
        ))}
        <button
          type="button"
          onClick={addExercisePerformance}
          className="rounded-full border border-coral text-coral px-4 py-2 text-sm font-medium hover:bg-coral/5 transition"
        >
          + 운동 수행능력 추가
        </button>
      </div>

      <div className="rounded-2xl border border-line bg-white px-5 py-4 mt-3 mb-3">
        <h2 className="font-display text-lg mb-1">표준 설문(PROM)</h2>
        <p className="text-xs text-ink/50">
          해당 부위 문제가 있는 회원에게만 필요한 설문만 작성해주세요. 아래 문항은 공식 원문을 그대로
          옮긴 것이 아니라 이해하기 쉽게 재구성한 것으로, 점수는 참고용입니다.
        </p>
      </div>
      <PromAccordion
        title="ODI (요추 기능장애)"
        scoreLabel={odiScore != null ? `${odiScore}%` : null}
        items={ODI_ITEMS}
        answers={odiAnswers}
        onAnswer={setOdiAnswer}
        isOpen={openExtra.has("odi")}
        toggleKey="odi"
        onToggle={toggleExtra}
      />
      <PromAccordion
        title="NDI (경추 기능장애)"
        scoreLabel={ndiScore != null ? `${ndiScore}%` : null}
        items={NDI_ITEMS}
        answers={ndiAnswers}
        onAnswer={setNdiAnswer}
        isOpen={openExtra.has("ndi")}
        toggleKey="ndi"
        onToggle={toggleExtra}
      />
      <PromAccordion
        title="QuickDASH (상지 기능장애)"
        scoreLabel={quickdashScore != null ? `${quickdashScore}` : null}
        items={QUICKDASH_ITEMS}
        answers={quickdashAnswers}
        onAnswer={setQuickdashAnswer}
        isOpen={openExtra.has("quickdash")}
        toggleKey="quickdash"
        onToggle={toggleExtra}
        statusMessage={
          quickdashScore == null
            ? null
            : quickdashScore <= 15
              ? {
                  met: true,
                  text: `QuickDASH ${quickdashScore}점 — 전환 기준(≤15) 충족, 퍼포먼스 단계로 전환할 수 있는 상태예요.`,
                }
              : {
                  met: false,
                  text: `QuickDASH ${quickdashScore}점 — 전환 기준(≤15) 미충족, 아직 통증 관리·재활 단계가 필요해요.`,
                }
        }
      />
      <PromAccordion
        title="KOOS-12 (무릎)"
        scoreLabel={koos12Score != null ? `${koos12Score}` : null}
        items={KOOS12_ITEMS}
        answers={koos12Answers}
        onAnswer={setKoos12Answer}
        isOpen={openExtra.has("koos12")}
        toggleKey="koos12"
        onToggle={toggleExtra}
      />
      <PromAccordion
        title="FAAM ADL (발·발목 일상)"
        scoreLabel={faamAdlScore != null ? `${faamAdlScore}%` : null}
        items={FAAM_ADL_ITEMS}
        answers={faamAdlAnswers}
        onAnswer={setFaamAdlAnswer}
        isOpen={openExtra.has("faamAdl")}
        toggleKey="faamAdl"
        onToggle={toggleExtra}
      />
      <PromAccordion
        title="FAAM 스포츠"
        scoreLabel={faamSportsScore != null ? `${faamSportsScore}%` : null}
        items={FAAM_SPORTS_ITEMS}
        answers={faamSportsAnswers}
        onAnswer={setFaamSportsAnswer}
        isOpen={openExtra.has("faamSports")}
        toggleKey="faamSports"
        onToggle={toggleExtra}
      />
      <PromAccordion
        title="STarT Back (요통 위험군 분류)"
        scoreLabel={startBackScore != null ? `${startBackScore.total}/9 · ${startBackScore.riskLabel}` : null}
        items={STARTBACK_ITEMS}
        answers={startbackAnswers}
        onAnswer={setStartbackAnswer}
        isOpen={openExtra.has("startback")}
        toggleKey="startback"
        onToggle={toggleExtra}
      />

      <Accordion
        label="체력 테스트 · 부하 유지 기간"
        isOpen={openExtra.has("fitness")}
        onToggle={() => toggleExtra("fitness")}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-4 py-4">
          <div>
            <label className="block text-xs text-ink/40 mb-1">홉 테스트 LSI (%)</label>
            <input
              type="number"
              value={hopTestLsi ?? ""}
              onChange={(e) => setHopTestLsi(e.target.value === "" ? null : Number(e.target.value))}
              placeholder="예: 92"
              className={inputClass()}
            />
          </div>
          <div>
            <label className="block text-xs text-ink/40 mb-1">CMJ(수직 점프) LSI (%)</label>
            <input
              type="number"
              value={cmjLsi ?? ""}
              onChange={(e) => setCmjLsi(e.target.value === "" ? null : Number(e.target.value))}
              placeholder="예: 92"
              className={inputClass()}
            />
          </div>
          <div>
            <label className="block text-xs text-ink/40 mb-1">햄스트링 근력 LSI (%)</label>
            <input
              type="number"
              value={hamstringLsi ?? ""}
              onChange={(e) => setHamstringLsi(e.target.value === "" ? null : Number(e.target.value))}
              placeholder="예: 92"
              className={inputClass()}
            />
          </div>
          <div>
            <label className="block text-xs text-ink/40 mb-1">무증상 점진 부하 유지 기간(주)</label>
            <input
              type="number"
              value={asymptomaticLoadingWeeks ?? ""}
              onChange={(e) =>
                setAsymptomaticLoadingWeeks(e.target.value === "" ? null : Number(e.target.value))
              }
              placeholder="예: 4"
              className={inputClass()}
            />
          </div>
        </div>
      </Accordion>

      <div className="rounded-2xl border border-line bg-white px-5 py-5 mt-3 mb-8">
        <h2 className="font-display text-lg mb-1">퍼포먼스 단계 전환 기준</h2>
        <p className="text-xs text-ink/50 mb-3">
          재활 단계에서 퍼포먼스(운동수행) 단계로 넘어가도 되는지 확인하는 체크리스트입니다. 미입력
          항목은 판단에서 제외됩니다.
        </p>
        <div
          className={[
            "rounded-xl px-4 py-2.5 text-sm font-medium mb-3",
            failedCriteria > 0
              ? "bg-coral/10 text-coral"
              : unknownCriteria > 0
                ? "bg-bone text-ink/60"
                : "bg-green-50 text-green-700",
          ].join(" ")}
        >
          {failedCriteria > 0
            ? `충족 ${passedCriteria} · 미충족 ${failedCriteria} · 미입력 ${unknownCriteria}`
            : unknownCriteria > 0
              ? `충족 ${passedCriteria} · 미입력 ${unknownCriteria} (전체 입력 시 재확인)`
              : "✅ 전환 기준 모두 충족"}
        </div>
        <ul className="divide-y divide-line/50">
          {performanceCriteria.map((c) => (
            <li key={c.label} className="flex items-center justify-between py-2 text-sm">
              <span className="flex items-center gap-2">
                <span>{criterionIcon(c.status)}</span>
                {c.label}
              </span>
              <span className="text-ink/50">{c.value}</span>
            </li>
          ))}
        </ul>
      </div>

      {error && <p className="text-sm text-coral mb-3 no-print">{error}</p>}

      <div className="flex gap-2 no-print">
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-full border border-line px-4 py-2.5 text-sm hover:bg-bone transition"
        >
          🖨️ 인쇄 / PDF 저장
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting}
          className="flex-1 rounded-full bg-ink text-white py-2.5 text-sm font-medium hover:bg-coral transition disabled:opacity-50"
        >
          {submitting ? "저장 중..." : isEditing ? "수정 저장하기" : "평가 저장하기"}
        </button>
      </div>
    </div>
  );
}
