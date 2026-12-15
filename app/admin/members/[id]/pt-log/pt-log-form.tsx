"use client";

import { Fragment, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { koreaTodayKey } from "@/lib/date";
import { computeE1rm } from "@/lib/exercise-performance";
import {
  PT_LOG_EQUIPMENT_LABELS,
  PT_LOG_EQUIPMENT_OPTIONS,
  PT_LOG_CIRCUIT_TYPE_OPTIONS,
  PT_LOG_CIRCUIT_TYPE_LABELS,
  PT_LOG_CIRCUIT_FIELD_CONFIG,
} from "@/lib/constants";
import { pastExerciseGroupKey, type PastCircuitEntry } from "./past-exercise-names";
import { PainTriggerSection } from "./pain-trigger-section";
import { AssessmentPainChart } from "../assessment/pain-chart";
import { PtLogDisclosureCard } from "@/app/components/PtLogDisclosureCard";
import { ConsultationNote } from "../assessment/consultation-note";
import { ExercisePerformanceChart } from "@/app/components/ExercisePerformanceChart";
import { useDraftAutosave, usePendingDraft, clearDraft } from "@/lib/use-draft-autosave";
import { DraftRestoreBanner } from "@/app/components/DraftRestoreBanner";
import type { AssessmentRow, PtLogRow, PtLogSetGroup } from "@/lib/db";
import type { MemberProgress } from "@/lib/schedule";

interface PtLogDraftData {
  logDate: string;
  memo: string;
  exercises: ExerciseInput[];
  activeMemberId: number;
}

interface SetGroupInput {
  weight: string;
  reps: string;
  sets: string;
  /** 체크하면 이 세트의 무게·횟수·RPE를 운동 수행능력(e1RM) 그래프에도 반영한다. */
  trackPerformance: boolean;
  rpe: string;
}

interface CircuitInput {
  type: string;
  minutes: string;
  rounds: string;
  workout: string;
}

interface ExerciseInput {
  name: string;
  equipment: string;
  groups: SetGroupInput[];
  note: string;
  /** equipment가 "circuit"일 때만 쓴다. */
  circuit: CircuitInput | null;
  /** kind가 "personal_exercise"일 때만 쓰는 완료 체크. */
  done: boolean;
}

/** 무게·횟수 칸이 순수 숫자인지 확인한다 — 숫자면 "kg"/placeholder에 단위를
    붙이고, "밴드 3단계"처럼 자유 텍스트면 그대로 보여준다. 자유 텍스트 기능이
    생기기 전에 저장된 옛 기록은 weight/reps가 숫자로 남아있을 수 있어서,
    String()로 먼저 바꿔주지 않으면 .trim()이 없어 페이지가 깨진다. */
function isNumericText(s: string | number): boolean {
  return /^-?\d+(\.\d+)?$/.test(String(s).trim());
}

function emptyGroup(): SetGroupInput {
  return { weight: "", reps: "", sets: "", trackPerformance: false, rpe: "" };
}

function emptyCircuit(): CircuitInput {
  return { type: PT_LOG_CIRCUIT_TYPE_OPTIONS[0].value, minutes: "", rounds: "", workout: "" };
}

/** 무게/변형 동작, 횟수/시간(초), 세트 입력칸 아래에 공통으로 쓰는 과거 기록
    자동완성 목록. 지금 입력한 값을 포함하는 과거 값만(최대 6개) 보여주고,
    누르면 onPick으로 바로 채워 넣는다. */
function PastValueSuggestions({
  options,
  query,
  onPick,
}: {
  options: string[];
  query: string;
  onPick: (value: string) => void;
}) {
  const matches = options
    .filter((o) => o !== query && (query === "" || o.includes(query)))
    .slice(0, 6);
  if (matches.length === 0) return null;
  return (
    <ul className="absolute z-10 top-full left-0 right-0 mt-1 rounded-lg border border-line bg-white shadow-md overflow-hidden">
      {matches.map((option) => (
        <li key={option}>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(option);
            }}
            className="block w-full text-left px-3 py-2 text-sm hover:bg-bone/60"
          >
            {option}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** "과거 운동이력" 다이얼의 선택지 한 줄 미리보기. */
function circuitEntryPreview(
  circuit: PastCircuitEntry["circuit"],
  config: { showRounds: boolean },
): string {
  const parts: string[] = [];
  if (circuit.minutes != null) parts.push(`${circuit.minutes}분`);
  if (config.showRounds && circuit.rounds != null) parts.push(`${circuit.rounds}라운드`);
  if (circuit.workout) parts.push(circuit.workout.replace(/\s*\n\s*/g, " "));
  return parts.join(" · ") || "(내용 없음)";
}

function emptyExercise(): ExerciseInput {
  return {
    name: "",
    equipment: PT_LOG_EQUIPMENT_OPTIONS[0].value,
    groups: [emptyGroup()],
    note: "",
    circuit: null,
    done: false,
  };
}

export interface PtLogFormInitialData {
  logDate: string;
  memo: string;
  exercises: ExerciseInput[];
}

/** 화면에 입력된 운동 목록을 저장용 형태로 정리하고, 체크해둔 세트를 운동
    수행능력(e1RM) 그래프용 평가 기록으로 뽑아낸다. 2:1 짝 탭이 있으면 각
    탭(회원)의 초안마다 따로 호출해서 서로 다른 결과를 얻는다. */
function buildSubmitPayload(exercises: ExerciseInput[], kind: "pt_log" | "personal_exercise") {
  const cleanedExercises = exercises
    .map((e) => {
      const done = kind === "personal_exercise" ? e.done : undefined;
      // 서킷 트레이닝은 이름을 직접 입력하지 않으므로 형식 이름(AMRAP 등)을
      // 이름으로 쓰고, 무게·횟수·세트 대신 circuit 기록을 담는다.
      if (e.equipment === "circuit" && e.circuit) {
        return {
          name: PT_LOG_CIRCUIT_TYPE_LABELS[e.circuit.type] ?? e.circuit.type,
          equipment: e.equipment,
          groups: [],
          note: e.note.trim(),
          done,
          circuit: {
            type: e.circuit.type,
            minutes: e.circuit.minutes === "" ? null : Number(e.circuit.minutes),
            rounds: e.circuit.rounds === "" ? null : Number(e.circuit.rounds),
            workout: e.circuit.workout.trim(),
          },
        };
      }
      return {
        name: e.name.trim(),
        equipment: e.equipment,
        groups: e.groups
          .filter((g) => g.weight !== "" || g.reps !== "" || g.sets !== "")
          .map((g) => ({
            weight: g.weight === "" ? null : g.weight.trim(),
            reps: g.reps === "" ? null : g.reps.trim(),
            sets: g.sets === "" ? null : Number(g.sets),
          })),
        note: e.note.trim(),
        done,
      };
    })
    .filter((e) => e.name.trim().length > 0);

  // 체크해둔 세트는 운동 수행능력(e1RM) 그래프용 평가 기록으로도 함께 남긴다.
  // 개인 운동에는 이 트래킹 UI 자체가 없다(코치가 감독하는 공식 기록만 반영).
  const performanceEntries =
    kind === "pt_log"
      ? exercises.flatMap((e) =>
          e.groups
            .filter(
              (g) =>
                g.trackPerformance &&
                g.rpe !== "" &&
                (g.weight === "" || isNumericText(g.weight)) &&
                (g.reps === "" || isNumericText(g.reps)),
            )
            .map((g) => ({
              exercise: e.name.trim(),
              note: "",
              weight: g.weight === "" ? null : Number(g.weight),
              reps: g.reps === "" ? null : Number(g.reps),
              rpe: Number(g.rpe),
            })),
        )
      : [];

  return { cleanedExercises, performanceEntries };
}

export function PtLogForm({
  memberId,
  memberName,
  ptLogId,
  initialData,
  pastExercises = [],
  pastExerciseGroups = {},
  pastExerciseNotes = {},
  pastExerciseWeightOptions = {},
  pastExerciseRepsOptions = {},
  pastExerciseSetsOptions = {},
  pastExerciseNoteOptions = {},
  pastCircuitEntries = {},
  kind = "pt_log",
  authToken,
  duoPartner = null,
  painTriggerPastNotes = {},
  pastPtLogs = {},
  consultationNotes = {},
  assessments = {},
  hasNextWeekSession = {},
  memberProgress = {},
  measurementReminders = [],
}: {
  memberId: number;
  memberName: string;
  ptLogId?: number;
  initialData?: PtLogFormInitialData;
  /** 2:1 PT로 짝지어진 회원. 새 PT 일지 작성 화면에서만 상단에 두 이름을 탭처럼
      보여준다. 짝 탭으로 처음 전환하는 순간 지금까지 적은 메모·운동 기록이
      그대로 복사되고, 그 이후로는 각 탭이 독립된 기록이라 어느 한쪽을 고쳐도
      다른 쪽에는 반영되지 않는다(handleSubmit의 draftsRef 참고). */
  duoPartner?: { id: number; name: string } | null;
  pastExercises?: string[];
  /** (운동 이름, 도구) -> 가장 최근에 그 조합으로 했을 때의 세트 그룹. 무게·횟수·
      세트 입력란에 회색 placeholder("지난번엔 이랬다")로만 보여주고 값으로 채우진
      않는다. 도구가 다르면(바벨 스쿼트 vs 덤벨 스쿼트) 다른 운동으로 취급한다. */
  pastExerciseGroups?: Record<string, PtLogSetGroup[]>;
  /** (운동 이름, 도구) -> 가장 최근에 그 조합에 적어둔 특이사항. 무게·횟수·세트와
      마찬가지로 회색 placeholder("지난번엔 이렇게 적었다")로만 보여주고 값으로
      채우진 않는다. */
  pastExerciseNotes?: Record<string, string>;
  /** (운동 이름, 도구) -> 그동안 그 조합에 적었던 무게·변형 동작 문구 목록(최신순,
      중복 없음). 운동 이름 자동완성처럼 입력칸 아래에 목록으로 보여주고 누르면
      바로 채워 넣는다. */
  pastExerciseWeightOptions?: Record<string, string[]>;
  /** (운동 이름, 도구) -> 그동안 그 조합에 적었던 횟수/시간(초) 목록(최신순, 중복
      없음). pastExerciseWeightOptions와 같은 방식의 클릭 자동완성용. */
  pastExerciseRepsOptions?: Record<string, string[]>;
  /** (운동 이름, 도구) -> 그동안 그 조합에 적었던 세트 수 목록(최신순, 중복 없음).
      pastExerciseWeightOptions와 같은 방식의 클릭 자동완성용. */
  pastExerciseSetsOptions?: Record<string, string[]>;
  /** (운동 이름, 도구) -> 그동안 그 조합에 적었던 특이사항 목록(최신순, 중복 없음).
      운동 이름 자동완성과 같은 방식의 클릭 자동완성용. */
  pastExerciseNoteOptions?: Record<string, string[]>;
  /** 형식(AMRAP 등)별 과거 서킷 트레이닝 기록. "과거 운동이력" 다이얼에서 골라
      그대로 불러오는 용도. */
  pastCircuitEntries?: Record<string, PastCircuitEntry[]>;
  /** "pt_log"(기본, 코치용 PT 일지)면 세트마다 운동 수행능력(e1RM) 반영 체크박스가
      보이고, "personal_exercise"(회원 개인 운동)면 그 대신 운동마다 완료 체크박스가
      보인다. */
  kind?: "pt_log" | "personal_exercise";
  /** 회원 개인 페이지(/my/[token])에서 쓸 때만 넘긴다 — 관리자 인증 없이 토큰으로
      본인 개인 운동만 만들고 고칠 수 있는 /api/my/[token]/personal-exercises로
      요청을 보낸다. 관리자 화면에서 개인 운동을 대신 기록할 때는 넘기지 않는다. */
  authToken?: string;
  /** 회원 id -> 그 회원이 과거에 남긴 통증 유발 동작 메모 목록. "통증 유발 동작
      기록" 섹션의 자동완성용. kind가 "pt_log"일 때만 그 섹션을 보여준다. */
  painTriggerPastNotes?: Record<number, string[]>;
  /** 회원 id -> 그 회원의 지난 PT 일지 목록. "이전 PT 일지" 섹션에서 기본적으로
      접힌 채로 보여주고, 펼쳤을 때만 내역을 렌더링한다. kind가 "pt_log"일 때만
      보여준다. */
  pastPtLogs?: Record<number, PtLogRow[]>;
  /** 회원 id -> 그 회원의 상담 내용. "상담 내용" 섹션에서 기본적으로 접힌 채로
      보여주고, 펼쳤을 때만 내용을 보여준다(회원 상세 화면에서는 항상 펼쳐진
      채로 보이는 같은 컴포넌트를 재사용한다). kind가 "pt_log"일 때만 보여준다. */
  consultationNotes?: Record<number, string>;
  /** 회원 id -> 그 회원의 평가 기록. "운동 수행능력 그래프"에서 기본적으로 접힌
      채로 보여주고, 펼쳤을 때만 그래프를 그린다. kind가 "pt_log"일 때만 보여준다. */
  assessments?: Record<number, AssessmentRow[]>;
  /** 회원 id -> 그 회원이 다음주(월~일)에 취소되지 않은 수업이 잡혀있는지.
      회원 목록의 "다음주 수업 예약" 체크 표시와 같은 기준이다. kind가
      "pt_log"일 때만 제목 옆에 보여준다. */
  hasNextWeekSession?: Record<number, boolean>;
  /** 회원 id -> 지금까지 구매한 총 세션 수 대비 진행한(지난) 세션 수(예:
      "4 / 30"). 회원 개인 페이지(/my/[token])와 같은 기준(computeMemberProgress).
      kind가 "pt_log"일 때만 제목 옆에 보여준다. */
  memberProgress?: Record<number, MemberProgress>;
  /** 이 회원(memberId, 짝 회원은 다루지 않음)에게 설정된 측정(인바디/운동 기록)
      알림 중 오늘이 그 주기에 닿은 것들 — 회원 하나당 여러 개일 수 있다. 새 PT
      일지 작성 화면에만 각각 큰 배너로 띄우고, "오늘 측정함" 체크박스로 저장
      시 그 알림만 주기를 리셋한다. */
  measurementReminders?: { id: number; message: string }[];
}) {
  const router = useRouter();
  const isEditing = ptLogId != null;
  const kindLabel = kind === "personal_exercise" ? "개인 운동" : "PT 일지";
  const [activeMemberId, setActiveMemberId] = useState(memberId);
  const activeMemberName =
    activeMemberId === memberId ? memberName : (duoPartner?.name ?? memberName);
  const [logDate, setLogDate] = useState(() => initialData?.logDate ?? koreaTodayKey());
  const [memo, setMemo] = useState(() => initialData?.memo ?? "");
  const [measuredReminderIds, setMeasuredReminderIds] = useState<Set<number>>(new Set());
  const showMeasurementBanner =
    kind === "pt_log" && !isEditing && !authToken && activeMemberId === memberId && measurementReminders.length > 0;
  function toggleMeasuredReminder(id: number, checked: boolean) {
    setMeasuredReminderIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  const [exercises, setExercises] = useState<ExerciseInput[]>(
    () => initialData?.exercises ?? [emptyExercise()],
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // 이름 입력 중 자동완성 목록을 띄울 운동의 인덱스. 한 번에 한 칸만 연다.
  const [suggestIndex, setSuggestIndex] = useState<number | null>(null);
  // 무게/변형 동작, 횟수/시간(초), 세트 자동완성을 띄울 입력칸. 운동마다 세트
  // 그룹이 여러 개라 `${exIndex}:${groupIndex}` 조합 키로 어느 칸인지 구분한다.
  const [weightSuggestKey, setWeightSuggestKey] = useState<string | null>(null);
  const [repsSuggestKey, setRepsSuggestKey] = useState<string | null>(null);
  const [setsSuggestKey, setSetsSuggestKey] = useState<string | null>(null);
  // 특이사항 자동완성을 띄울 운동의 인덱스.
  const [noteSuggestIndex, setNoteSuggestIndex] = useState<number | null>(null);
  // 운동 카드를 드래그로 재정렬할 때 — 끌고 있는 카드는 흐리게, 지금 올려놓은
  // 카드는 테두리로 강조해서 드래그가 실제로 진행되고 있는지 보이게 한다.
  const [draggingExerciseIndex, setDraggingExerciseIndex] = useState<number | null>(null);
  const [dragOverExerciseIndex, setDragOverExerciseIndex] = useState<number | null>(null);

  // 2:1 짝 탭별로 독립된 초안을 보관한다. 어떤 회원의 탭에도 아직 없으면(=처음
  // 그 탭으로 전환하는 순간) 지금 화면에 있는 값을 그대로 복사해 넣고, 그
  // 다음부터는 각 탭이 완전히 독립된 상태로 움직인다 — 한쪽 탭에서 고친 내용이
  // 다른 쪽 탭에는 절대 반영되지 않는다.
  const draftsRef = useRef<Record<number, { memo: string; exercises: ExerciseInput[] }>>({});

  function switchActiveMember(targetId: number) {
    if (targetId === activeMemberId) return;
    draftsRef.current[activeMemberId] = { memo, exercises };
    if (!draftsRef.current[targetId]) {
      draftsRef.current[targetId] = { memo, exercises };
    }
    const target = draftsRef.current[targetId];
    setMemo(target.memo);
    setExercises(target.exercises);
    setActiveMemberId(targetId);
  }

  // 2:1 짝 탭 중 지금 보고 있는 탭의 내용만 임시저장한다(draftsRef에 들어있는
  // 반대쪽 탭 초안까지는 다루지 않음 — 렌더링 중에 ref를 읽을 수 없는 제약도 있고,
  // 흔치 않은 경우라 복잡도를 늘릴 만큼 가치가 크지 않다).
  const localDraftKey = `shinna-draft:pt-log:${kind}:${authToken ? "self" : "admin"}:${memberId}:${ptLogId ?? "new"}`;
  const localDraftSnapshot: PtLogDraftData = { logDate, memo, exercises, activeMemberId };
  const {
    pendingDraft: pendingLocalDraft,
    resolved: localDraftResolved,
    resolve: resolveLocalDraft,
    discard: discardLocalDraft,
  } = usePendingDraft<PtLogDraftData>(localDraftKey);
  useDraftAutosave(localDraftKey, localDraftSnapshot, localDraftResolved);

  function restoreLocalDraft() {
    if (!pendingLocalDraft) return;
    setLogDate(pendingLocalDraft.logDate);
    setMemo(pendingLocalDraft.memo);
    setExercises(pendingLocalDraft.exercises);
    setActiveMemberId(pendingLocalDraft.activeMemberId);
    resolveLocalDraft();
  }

  function updateExercise(index: number, patch: Partial<ExerciseInput>) {
    setExercises((prev) => prev.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  }

  /** 운동 이름·도구 조합이 과거에 기록한 조합과 정확히 일치하게 바뀌면, 그때
      세트 그룹이 여러 개였을 경우 지금 칸에도 똑같은 개수만큼 빈 그룹을 미리
      만들어둔다(값은 비운 채, placeholder로만 과거 기록을 보여줌). 이미 뭔가
      입력해둔 그룹이 있으면 건드리지 않는다. 이름·도구 둘 중 하나만 바뀌어도
      호출되므로, 바뀌지 않은 나머지 값은 patch에 넣지 않고 그대로 둔다. */
  function updateExerciseNameOrEquipment(index: number, patch: Partial<Pick<ExerciseInput, "name" | "equipment">>) {
    setExercises((prev) =>
      prev.map((e, i) => {
        if (i !== index) return e;
        const next = { ...e, ...patch };
        if (patch.equipment !== undefined) {
          // 서킷 트레이닝으로 바꾸면 형식 다이얼(AMRAP 등) 상태를 새로 만들고,
          // 서킷에서 다른 도구로 바꾸면 서킷 기록은 지운다.
          next.circuit = patch.equipment === "circuit" ? (e.circuit ?? emptyCircuit()) : null;
        }
        const past = pastExerciseGroups[pastExerciseGroupKey(next.name.trim(), next.equipment)];
        const allEmpty = next.groups.every((g) => g.weight === "" && g.reps === "" && g.sets === "");
        if (past && allEmpty && past.length > next.groups.length) {
          const groups = [...next.groups];
          while (groups.length < past.length) groups.push(emptyGroup());
          return { ...next, groups };
        }
        return next;
      }),
    );
  }

  function updateCircuit(exIndex: number, patch: Partial<CircuitInput>) {
    setExercises((prev) =>
      prev.map((e, i) => (i === exIndex && e.circuit ? { ...e, circuit: { ...e.circuit, ...patch } } : e)),
    );
  }

  function updateGroup(exIndex: number, groupIndex: number, patch: Partial<SetGroupInput>) {
    setExercises((prev) =>
      prev.map((e, i) =>
        i === exIndex
          ? { ...e, groups: e.groups.map((g, gi) => (gi === groupIndex ? { ...g, ...patch } : g)) }
          : e,
      ),
    );
  }

  function addExercise() {
    setExercises((prev) => [...prev, emptyExercise()]);
  }

  /** 운동 카드 사이의 "+"를 눌러, 그 자리(index)에 새 빈 운동을 끼워 넣는다. */
  function insertExerciseAt(index: number) {
    setExercises((prev) => {
      const next = [...prev];
      next.splice(index, 0, emptyExercise());
      return next;
    });
  }

  function removeExercise(index: number) {
    setExercises((prev) => prev.filter((_, i) => i !== index));
  }

  /** 운동 카드를 드래그해서 fromIndex 자리의 카드를 toIndex 위치로 옮긴다. */
  function moveExercise(fromIndex: number, toIndex: number) {
    setExercises((prev) => {
      if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function handleExerciseDrop(e: React.DragEvent, toIndex: number) {
    e.preventDefault();
    setDragOverExerciseIndex(null);
    if (draggingExerciseIndex != null) moveExercise(draggingExerciseIndex, toIndex);
    setDraggingExerciseIndex(null);
  }

  function addGroup(exIndex: number) {
    setExercises((prev) =>
      prev.map((e, i) => (i === exIndex ? { ...e, groups: [...e.groups, emptyGroup()] } : e)),
    );
  }

  function removeGroup(exIndex: number, groupIndex: number) {
    setExercises((prev) =>
      prev.map((e, i) =>
        i === exIndex ? { ...e, groups: e.groups.filter((_, gi) => gi !== groupIndex) } : e,
      ),
    );
  }

  async function handleSubmit() {
    // 지금 화면(activeMemberId 탭)에 있는 값을 그 탭의 초안으로 먼저 저장해둔다
    // — 짝 탭으로 한 번도 전환하지 않고 바로 저장을 눌러도 draftsRef[memberId]가
    // 채워지도록 하기 위함.
    draftsRef.current[activeMemberId] = { memo, exercises };

    const primaryDraft = draftsRef.current[memberId] ?? { memo, exercises };
    // 짝 탭을 실제로 열어봤을 때만(=독립적으로 고쳤을 수 있을 때만) 그 초안을
    // 함께 보낸다. 열어본 적이 없으면 서버가 예전처럼 primary 내용을 그대로
    // 복사한다.
    const partnerDraft = duoPartner && !isEditing ? draftsRef.current[duoPartner.id] : undefined;

    const primaryPayload = buildSubmitPayload(primaryDraft.exercises, kind);
    const partnerPayload = partnerDraft ? buildSubmitPayload(partnerDraft.exercises, kind) : null;

    setSubmitting(true);
    setError(null);
    try {
      // 회원 개인 페이지(authToken 있음)에서는 토큰 인증 라우트로, 관리자
      // 화면에서는 관리자 라우트로 보낸다. PT 일지는 항상 관리자 전용이라
      // authToken이 있을 일이 없다.
      let url: string;
      if (authToken) {
        url = isEditing
          ? `/api/my/${authToken}/personal-exercises/${ptLogId}`
          : `/api/my/${authToken}/personal-exercises`;
      } else if (kind === "personal_exercise") {
        url = isEditing
          ? `/api/admin/personal-exercises/${ptLogId}`
          : `/api/admin/members/${memberId}/personal-exercises`;
      } else {
        url = isEditing ? `/api/admin/pt-logs/${ptLogId}` : `/api/admin/members/${memberId}/pt-logs`;
      }
      // 새 PT 일지 작성 시엔 운동 수행능력(그래프 기록 체크)까지 같은 요청에
      // 실어 보낸다 — 서버가 이 요청 하나 안에서만 2:1 짝 회원에게도 복사하므로,
      // 별도 요청으로 쪼개면 짝 동기화가 빠진다. 수정(edit)은 짝에게 동기화하지
      // 않으므로 예전처럼 별도 요청으로 평가 기록에만 남긴다.
      const res = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logDate,
          memo: primaryDraft.memo,
          exercises: primaryPayload.cleanedExercises,
          ...(!isEditing && primaryPayload.performanceEntries.length > 0
            ? { performanceEntries: primaryPayload.performanceEntries }
            : {}),
          ...(showMeasurementBanner ? { measuredReminderIds: Array.from(measuredReminderIds) } : {}),
          ...(!isEditing && partnerDraft && partnerPayload
            ? {
                partnerOverride: {
                  memo: partnerDraft.memo,
                  exercises: partnerPayload.cleanedExercises,
                  performanceEntries: partnerPayload.performanceEntries,
                },
              }
            : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "저장에 실패했어요.");
        return;
      }
      if (isEditing && primaryPayload.performanceEntries.length > 0) {
        await fetch(`/api/admin/members/${memberId}/assessments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            evaluatedAt: logDate,
            exercisePerformance: primaryPayload.performanceEntries,
          }),
        });
      }
      clearDraft(localDraftKey);
      const redirectHref = authToken
        ? `/my/${authToken}/personal-exercise`
        : `/admin/members/${activeMemberId}/pt-log`;
      router.push(redirectHref);
      router.refresh();
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      {pendingLocalDraft && (
        <DraftRestoreBanner onRestore={restoreLocalDraft} onDiscard={discardLocalDraft} />
      )}
      {duoPartner && !isEditing && (
        <div className="flex items-center gap-2 mb-4">
          <button
            type="button"
            onClick={() => switchActiveMember(memberId)}
            className={[
              "rounded-full px-4 py-1.5 text-sm font-medium transition",
              activeMemberId === memberId
                ? "bg-ink text-white"
                : "border border-line text-ink/60 hover:border-coral hover:text-coral",
            ].join(" ")}
          >
            {memberName}
          </button>
          <button
            type="button"
            onClick={() => switchActiveMember(duoPartner.id)}
            className={[
              "rounded-full px-4 py-1.5 text-sm font-medium transition",
              activeMemberId === duoPartner.id
                ? "bg-ink text-white"
                : "border border-line text-ink/60 hover:border-coral hover:text-coral",
            ].join(" ")}
          >
            {duoPartner.name}
          </button>
          <span className="text-xs text-ink/40">
            2:1 PT · 탭 전환 시 지금 기록이 복사되고, 이후 각자 독립적으로 수정돼요
          </span>
        </div>
      )}
      <p className="text-sm tracking-[0.2em] text-coral uppercase mb-1">
        {kind === "personal_exercise" ? "Personal Exercise" : "PT Log"}
      </p>
      <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
        <h1 className="font-display text-2xl">
          {activeMemberName}님의 {isEditing ? `${kindLabel} 수정` : `새 ${kindLabel}`}
        </h1>
        {kind === "pt_log" && (
          <div className="flex items-center gap-3 text-xs shrink-0">
            {memberProgress[activeMemberId] && memberProgress[activeMemberId].totalSessions > 0 && (
              <span className="text-ink/50">
                PT {memberProgress[activeMemberId].doneCount} / {memberProgress[activeMemberId].totalSessions}
              </span>
            )}
            <div className="flex items-center gap-1.5">
              <span
                className={[
                  "flex h-4 w-4 items-center justify-center rounded border",
                  hasNextWeekSession[activeMemberId]
                    ? "border-sage bg-sage text-white"
                    : "border-line text-transparent",
                ].join(" ")}
              >
                ✓
              </span>
              <span className="text-ink/50">다음주 수업 예약</span>
            </div>
          </div>
        )}
      </div>

      {showMeasurementBanner && (
        <div className="rounded-2xl border-2 border-coral bg-coral/10 px-5 py-4 mb-4 space-y-3">
          <p className="font-display text-base text-coral">📏 측정할 때예요</p>
          {measurementReminders.map((reminder) => (
            <div key={reminder.id} className="border-t border-coral/20 pt-3 first:border-t-0 first:pt-0">
              <p className="text-sm text-ink/80 whitespace-pre-wrap mb-2">{reminder.message}</p>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={measuredReminderIds.has(reminder.id)}
                  onChange={(e) => toggleMeasuredReminder(reminder.id, e.target.checked)}
                />
                오늘 측정함
              </label>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl bg-white border border-line/60 shadow-sm px-5 py-5 mb-4 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1.5">날짜</label>
          <input
            type="date"
            value={logDate}
            onChange={(e) => setLogDate(e.target.value)}
            className="block w-full max-w-full box-border rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral appearance-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">메모</label>
          <textarea
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            rows={2}
            placeholder="오늘 컨디션, 특이사항 등"
            className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral resize-none"
          />
        </div>
        {kind === "pt_log" && (
          <p className="text-xs text-ink/40">
            운동수행 능력은 PT 일지 목록의 그래프 아래 섹션에서 바로 남길 수 있어요.
          </p>
        )}
      </div>

      {/* 아래 세 섹션은 탭 전환(짝 PT) 시 activeMemberId가 바뀔 때마다 완전히
          새로 펼침 상태를 초기화하려고 key를 쓴다. 형제 엘리먼트끼리 key 값이
          겹치면(예: 전부 그냥 activeMemberId만 쓰면) 탭을 왔다갔다 할 때마다
          이전 카드가 사라지지 않고 계속 쌓이는 렌더링 버그가 있었다 — 각자
          다른 접두사를 붙여 key가 겹치지 않게 한다. */}
      {kind === "pt_log" && (
        <PtLogDisclosureCard
          key={`disclosure-${activeMemberId}`}
          title={`🏋️ ${activeMemberName}님의 이전 PT 일지`}
          ptLogs={pastPtLogs[activeMemberId] ?? []}
        />
      )}

      {kind === "pt_log" && (
        <ConsultationNote
          key={`consultation-${activeMemberId}`}
          memberId={activeMemberId}
          initialValue={consultationNotes[activeMemberId] ?? ""}
          collapsible
        />
      )}

      {kind === "pt_log" && (
        <AssessmentPainChart
          key={`pain-chart-${activeMemberId}`}
          assessments={assessments[activeMemberId] ?? []}
        />
      )}

      {kind === "pt_log" && (
        <PainTriggerSection
          key={`pain-trigger-${activeMemberId}`}
          memberId={activeMemberId}
          pastNotes={painTriggerPastNotes[activeMemberId] ?? []}
        />
      )}

      {kind === "pt_log" && (
        <ExercisePerformanceChart
          key={`performance-chart-${activeMemberId}`}
          memberId={activeMemberId}
          assessments={assessments[activeMemberId] ?? []}
        />
      )}

      <div className="space-y-3 mb-4">
        {exercises.map((ex, exIndex) => (
          <Fragment key={exIndex}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (draggingExerciseIndex != null && dragOverExerciseIndex !== exIndex) {
                setDragOverExerciseIndex(exIndex);
              }
            }}
            onDragLeave={(e) => {
              if (dragOverExerciseIndex === exIndex && !e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverExerciseIndex(null);
              }
            }}
            onDrop={(e) => handleExerciseDrop(e, exIndex)}
            className={[
              "rounded-2xl bg-white border shadow-sm px-5 py-4 transition",
              dragOverExerciseIndex === exIndex ? "border-coral ring-2 ring-coral/30 bg-coral/5" : "border-line/60",
              draggingExerciseIndex === exIndex ? "opacity-30" : "",
            ].join(" ")}
          >
            <div className="flex items-center mb-3 gap-2">
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  setDraggingExerciseIndex(exIndex);
                  e.dataTransfer.setData("text/plain", String(exIndex));
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => {
                  setDraggingExerciseIndex(null);
                  setDragOverExerciseIndex(null);
                }}
                className="shrink-0 cursor-grab select-none px-1 text-ink/40 hover:text-coral active:cursor-grabbing"
                aria-label="드래그해서 운동 순서 변경"
              >
                ⠿
              </button>
              <select
                value={ex.equipment}
                onChange={(e) => updateExerciseNameOrEquipment(exIndex, { equipment: e.target.value })}
                className="w-32 shrink-0 rounded-lg border border-line bg-white px-2 py-2 text-sm outline-none focus:border-coral"
              >
                {PT_LOG_EQUIPMENT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {ex.equipment === "circuit" ? (
                <select
                  value={ex.circuit?.type ?? PT_LOG_CIRCUIT_TYPE_OPTIONS[0].value}
                  onChange={(e) => updateCircuit(exIndex, { type: e.target.value })}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-coral"
                >
                  {PT_LOG_CIRCUIT_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}({o.description})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="relative min-w-0 flex-1">
                  <input
                    value={ex.name}
                    onChange={(e) => updateExerciseNameOrEquipment(exIndex, { name: e.target.value })}
                    onFocus={() => setSuggestIndex(exIndex)}
                    onBlur={() => setTimeout(() => setSuggestIndex(null), 150)}
                    placeholder="운동 이름 (예: 스쿼트)"
                    className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
                  />
                  {suggestIndex === exIndex &&
                    ex.name.trim().length > 0 &&
                    (() => {
                      const query = ex.name.trim();
                      const matches = pastExercises
                        .filter((name) => name !== query && name.includes(query))
                        .slice(0, 6);
                      if (matches.length === 0) return null;
                      return (
                        <ul className="absolute z-10 top-full left-0 right-0 mt-1 rounded-lg border border-line bg-white shadow-md overflow-hidden">
                          {matches.map((name) => (
                            <li key={name}>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  updateExerciseNameOrEquipment(exIndex, { name });
                                  setSuggestIndex(null);
                                }}
                                className="block w-full text-left px-3 py-2 text-sm hover:bg-bone/60"
                              >
                                {name}
                              </button>
                            </li>
                          ))}
                        </ul>
                      );
                    })()}
                </div>
              )}
              {kind === "personal_exercise" && (
                <label className="flex items-center gap-1 shrink-0 text-xs text-ink/60 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={ex.done}
                    onChange={(e) => updateExercise(exIndex, { done: e.target.checked })}
                  />
                  완료
                </label>
              )}
              {exercises.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeExercise(exIndex)}
                  className="shrink-0 text-ink/40 hover:text-coral text-sm"
                  aria-label="운동 삭제"
                >
                  ×
                </button>
              )}
            </div>

            {ex.equipment === "circuit" && ex.circuit ? (
              (() => {
                const circuit = ex.circuit;
                const config = PT_LOG_CIRCUIT_FIELD_CONFIG[circuit.type] ?? PT_LOG_CIRCUIT_FIELD_CONFIG.amrap;
                const pastEntries = pastCircuitEntries[circuit.type] ?? [];
                return (
                  <div className="space-y-2">
                    {pastEntries.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const entry = pastEntries[Number(e.target.value)];
                          if (!entry) return;
                          updateCircuit(exIndex, {
                            minutes: entry.circuit.minutes == null ? "" : String(entry.circuit.minutes),
                            rounds: entry.circuit.rounds == null ? "" : String(entry.circuit.rounds),
                            workout: entry.circuit.workout,
                          });
                        }}
                        className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink/50 outline-none focus:border-coral"
                      >
                        <option value="" disabled>
                          과거 {PT_LOG_CIRCUIT_TYPE_LABELS[circuit.type] ?? ""} 운동이력 불러오기
                        </option>
                        {pastEntries.map((entry, i) => (
                          <option key={i} value={i}>
                            {entry.logDate} · {circuitEntryPreview(entry.circuit, config)}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        value={circuit.minutes}
                        onChange={(e) => updateCircuit(exIndex, { minutes: e.target.value })}
                        placeholder={config.minutesLabel}
                        className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-coral"
                      />
                      {config.showRounds && (
                        <input
                          type="number"
                          inputMode="numeric"
                          value={circuit.rounds}
                          onChange={(e) => updateCircuit(exIndex, { rounds: e.target.value })}
                          placeholder={config.roundsLabel}
                          className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-coral"
                        />
                      )}
                    </div>
                    <textarea
                      value={circuit.workout}
                      onChange={(e) => updateCircuit(exIndex, { workout: e.target.value })}
                      rows={3}
                      placeholder="주어진 운동 (예: 스쿼트 10개, 버피 10개)"
                      className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral resize-none"
                    />
                  </div>
                );
              })()
            ) : (
              <div className="space-y-2">
                {ex.groups.map((g, groupIndex) => {
                  const pastGroups = pastExerciseGroups[pastExerciseGroupKey(ex.name.trim(), ex.equipment)];
                  const pastGroup = pastGroups?.[groupIndex];
                  const weightPlaceholder =
                    pastGroup?.weight != null
                      ? `(${PT_LOG_EQUIPMENT_LABELS[ex.equipment] ?? ex.equipment}) ${pastGroup.weight}${
                          isNumericText(pastGroup.weight) ? "kg" : ""
                        }`
                      : "kg / 변형 동작";
                  const repsPlaceholder =
                    pastGroup?.reps != null ? String(pastGroup.reps) : "횟수 / 시간(초)";
                  const groupKey = `${exIndex}:${groupIndex}`;
                  const exerciseGroupKey = pastExerciseGroupKey(ex.name.trim(), ex.equipment);
                  const weightOptions = pastExerciseWeightOptions[exerciseGroupKey] ?? [];
                  const repsOptions = pastExerciseRepsOptions[exerciseGroupKey] ?? [];
                  const setsOptions = pastExerciseSetsOptions[exerciseGroupKey] ?? [];
                  return (
                  <div key={groupIndex} className="space-y-1.5">
                    <div className="flex items-center gap-1">
                      <div className="relative min-w-0 flex-[3]">
                        <input
                          // inputMode="decimal" + pattern은 iOS에서 "힌트"일 뿐이라 기기/버전에
                          // 따라 무시되고 직전에 쓰던 한글 키패드가 그대로 뜨는 경우가 있었다
                          // (세트 칸의 type="number"는 힌트가 아니라 실제 타입이라 항상 숫자
                          // 키패드가 뜸). type="tel"은 number와 마찬가지로 iOS가 무조건 숫자
                          // 키패드(전화 키패드 모양)를 띄우는 "실제 타입"이면서도, number처럼
                          // 입력값을 숫자로 강제하진 않아 "밴드 3단계" 같은 변형 동작 텍스트도
                          // 그대로 입력할 수 있다. inputMode="decimal"은 그 숫자 키패드에서
                          // +*# 대신 소수점(.)이 보이게 하는 역할만 보탠다.
                          type="tel"
                          inputMode="decimal"
                          autoComplete="off"
                          value={g.weight}
                          onChange={(e) => updateGroup(exIndex, groupIndex, { weight: e.target.value })}
                          onFocus={() => setWeightSuggestKey(groupKey)}
                          onBlur={() => setTimeout(() => setWeightSuggestKey(null), 150)}
                          placeholder={weightPlaceholder}
                          className="w-full rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-coral"
                        />
                        {weightSuggestKey === groupKey && (
                          <PastValueSuggestions
                            options={weightOptions}
                            query={g.weight.trim()}
                            onPick={(weight) => {
                              updateGroup(exIndex, groupIndex, { weight });
                              setWeightSuggestKey(null);
                            }}
                          />
                        )}
                      </div>
                      <div className="relative min-w-0 flex-[1]">
                        <input
                          type="text"
                          value={g.reps}
                          onChange={(e) => updateGroup(exIndex, groupIndex, { reps: e.target.value })}
                          onFocus={() => setRepsSuggestKey(groupKey)}
                          onBlur={() => setTimeout(() => setRepsSuggestKey(null), 150)}
                          placeholder={repsPlaceholder}
                          className="w-full rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-coral"
                        />
                        {repsSuggestKey === groupKey && (
                          <PastValueSuggestions
                            options={repsOptions}
                            query={g.reps.trim()}
                            onPick={(reps) => {
                              updateGroup(exIndex, groupIndex, { reps });
                              setRepsSuggestKey(null);
                            }}
                          />
                        )}
                      </div>
                      <div className="relative min-w-0 flex-[1]">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={g.sets}
                          onChange={(e) => updateGroup(exIndex, groupIndex, { sets: e.target.value })}
                          onFocus={() => setSetsSuggestKey(groupKey)}
                          onBlur={() => setTimeout(() => setSetsSuggestKey(null), 150)}
                          placeholder={pastGroup?.sets != null ? String(pastGroup.sets) : "세트"}
                          className="w-full rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-coral"
                        />
                        {setsSuggestKey === groupKey && (
                          <PastValueSuggestions
                            options={setsOptions}
                            query={g.sets.trim()}
                            onPick={(sets) => {
                              updateGroup(exIndex, groupIndex, { sets });
                              setSetsSuggestKey(null);
                            }}
                          />
                        )}
                      </div>
                      {kind === "pt_log" && (
                        <label className="flex items-center gap-1 shrink-0 text-[11px] text-ink/50 whitespace-nowrap">
                          그래프 기록
                          <input
                            type="checkbox"
                            checked={g.trackPerformance}
                            onChange={(e) =>
                              updateGroup(exIndex, groupIndex, { trackPerformance: e.target.checked })
                            }
                            title="이 세트를 운동 수행능력(e1RM) 그래프에 반영"
                            className="shrink-0"
                          />
                        </label>
                      )}
                      {ex.groups.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeGroup(exIndex, groupIndex)}
                          className="shrink-0 text-ink/40 hover:text-coral text-sm"
                          aria-label="세트 그룹 삭제"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    {g.trackPerformance && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          value={g.rpe}
                          onChange={(e) => updateGroup(exIndex, groupIndex, { rpe: e.target.value })}
                          className="rounded-lg border border-line bg-white px-2 py-1.5 text-sm outline-none focus:border-coral"
                        >
                          <option value="">RPE 선택 — 운동 수행능력 그래프에 반영돼요</option>
                          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                            <option key={v} value={v}>
                              RPE {v}
                            </option>
                          ))}
                        </select>
                        {g.rpe &&
                          (() => {
                            const e1rm = computeE1rm(
                              isNumericText(g.weight) ? Number(g.weight) : null,
                              isNumericText(g.reps) ? Number(g.reps) : null,
                              Number(g.rpe),
                            );
                            return e1rm != null ? (
                              <span className="text-xs text-ink/50">예상 1RM {e1rm}kg</span>
                            ) : null;
                          })()}
                      </div>
                    )}
                  </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => addGroup(exIndex)}
                  className="text-xs text-coral hover:underline"
                >
                  + 세트 그룹 추가 (같은 운동, 다른 무게)
                </button>
              </div>
            )}

            <div className="relative mt-3">
              <input
                value={ex.note}
                onChange={(e) => updateExercise(exIndex, { note: e.target.value })}
                onFocus={() => setNoteSuggestIndex(exIndex)}
                onBlur={() => setTimeout(() => setNoteSuggestIndex(null), 150)}
                placeholder={
                  pastExerciseNotes[pastExerciseGroupKey(ex.name.trim(), ex.equipment)] ??
                  "특이사항 (예: 자세 보정, 통증 반응 등)"
                }
                className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
              />
              {noteSuggestIndex === exIndex &&
                (() => {
                  const query = ex.note.trim();
                  const options = pastExerciseNoteOptions[pastExerciseGroupKey(ex.name.trim(), ex.equipment)] ?? [];
                  const matches = options
                    .filter((note) => note !== query && (query === "" || note.includes(query)))
                    .slice(0, 6);
                  if (matches.length === 0) return null;
                  return (
                    <ul className="absolute z-10 top-full left-0 right-0 mt-1 rounded-lg border border-line bg-white shadow-md overflow-hidden">
                      {matches.map((note) => (
                        <li key={note}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              updateExercise(exIndex, { note });
                              setNoteSuggestIndex(null);
                            }}
                            className="block w-full text-left px-3 py-2 text-sm hover:bg-bone/60"
                          >
                            {note}
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
            </div>
          </div>
          {exIndex < exercises.length - 1 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => insertExerciseAt(exIndex + 1)}
                aria-label="이 사이에 운동 추가"
                title="이 사이에 운동 추가"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-white text-ink/50 shadow-sm transition hover:border-coral hover:text-coral hover:scale-110"
              >
                +
              </button>
            </div>
          )}
          </Fragment>
        ))}

        <button
          type="button"
          onClick={addExercise}
          className="w-full rounded-xl border border-dashed border-line px-4 py-2.5 text-sm text-ink/60 hover:border-coral/40 hover:text-coral transition"
        >
          + 운동 추가
        </button>
      </div>

      {error && <p className="text-sm text-coral mb-3">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex-1 rounded-full border border-line py-2.5 text-sm hover:bg-bone transition"
        >
          취소
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting}
          className="flex-1 rounded-full bg-ink text-white py-2.5 text-sm font-medium hover:bg-coral transition disabled:opacity-50"
        >
          {submitting ? "저장 중..." : isEditing ? "수정 저장" : "저장"}
        </button>
      </div>
    </div>
  );
}
