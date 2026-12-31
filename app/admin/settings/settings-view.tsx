"use client";

import { useMemo, useState } from "react";
import { isMoreThanDaysAgo } from "@/lib/date";
import type {
  AdminDeviceRow,
  CoachRow,
  EmploymentType,
  HolidayRow,
  NoticeRow,
  RecurringEventCycle,
  RecurringEventRow,
  SettingsMemoRow,
} from "@/lib/db";
import {
  LEAVE_TYPE_LABELS,
  LEAVE_TYPE_OPTIONS,
  SHORTENED_LEAVE_DIRECTION_LABELS,
  SHORTENED_LEAVE_DIRECTION_OPTIONS,
  SHORTENED_LEAVE_HOUR_OPTIONS,
  type LeaveTypeValue,
  type ShortenedLeaveDirection,
} from "@/lib/constants";
import { SyncDiagnostics } from "./sync-diagnostics";
import { SmsTest } from "./sms-test";
import { SmsTemplatesSection } from "./sms-templates-section";
import { ScheduleWidgetSection } from "./schedule-widget-section";
import type { SmsTemplateKey } from "@/lib/sms-templates";
import { MemoPad } from "../memo-pad";
import { NoticesView } from "../notices/notices-view";

const HOUR_OPTIONS = Array.from({ length: 25 }, (_, i) => i); // 0~24시(종료 시각용 24 포함)

// 휴가 규정표를 근거 조항(제6조/제11조)별로 나눠 보여주기 위한 등장 순서
// 그대로의 중복 제거 목록.
const LEAVE_RULE_GROUPS = Array.from(new Set(LEAVE_TYPE_OPTIONS.map((o) => o.ruleLabel)));

// lib/recurring-events.ts는 서버 전용 DB 클라이언트(pg)를 물고 있어 클라이언트
// 컴포넌트에서 import하면 번들이 깨지므로, 라벨만 이 파일에 그대로 복제해 둔다.
const CYCLE_LABELS: Record<RecurringEventCycle, string> = {
  monthly: "매달",
  quarterly: "분기(3·6·9·12월)",
  weekly: "매주",
  biweekly: "격주",
};

const WEEKLY_CYCLES = new Set<RecurringEventCycle>(["weekly", "biweekly"]);

// 정기 일정의 요일(매주/격주 전용)은 1=월 ~ 5=금만 고를 수 있다 — 토·일요일을
// 고르면 날짜 계산 로직이 항상 다음 평일로 밀어버려 "매주 토요일"처럼 의도한
// 요일에 전혀 반영되지 않으므로 아예 선택지에서 뺀다.
const RECURRING_WEEKDAY_OPTIONS = [
  { value: 1, label: "월" },
  { value: 2, label: "화" },
  { value: 3, label: "수" },
  { value: 4, label: "목" },
  { value: 5, label: "금" },
];

// 매달/분기의 "N째주 요일" 패턴(예: 첫째주 수요일)은 매주/격주와 달리 토요일도
// 고를 수 있다 — 스튜디오가 토요일엔 당직 코치가 9~15시로 정식 운영하는 영업일
// 이라, 토요일로 계산된 날짜는 평일로 밀리지 않고 그대로 쓰인다.
const RECURRING_WEEKDAY_OPTIONS_WITH_SAT = [...RECURRING_WEEKDAY_OPTIONS, { value: 6, label: "토" }];

const WEEK_OF_MONTH_OPTIONS = [
  { value: 1, label: "첫째주" },
  { value: 2, label: "둘째주" },
  { value: 3, label: "셋째주" },
  { value: 4, label: "넷째주" },
  { value: 5, label: "마지막주" },
];

const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  regular: "정직원",
  freelancer: "프리랜서",
  team_lead: "팀장",
  owner: "대표",
};

// lib/schedule.ts는 서버 전용 DB 클라이언트(pg)를 물고 있어 클라이언트 컴포넌트에서
// import하면 번들이 깨지므로, 타입만 이 파일에 그대로 복제해 둔다.
// weekdayStarts/weekdayEnds는 5개 배열(0=월 ~ 4=금)이지만, 이 화면에서는 오전조/오후조
// 프리셋으로만 저장해 다섯 값이 항상 같다. 토요일 값(saturdayStart/End)은 더 이상 이
// 화면에서 편집하지 않는다 — 토요일·공휴일 근무는 아래 당직 캘린더에서 9~15시 고정으로 배정된다.
export interface CoachWorkingHours {
  weekdayStarts: number[];
  weekdayEnds: number[];
  saturdayStart: number;
  saturdayEnd: number;
}

/** "오전조 전체 적용"/"오후조 전체 적용" 버튼은 월~금 다섯 요일 모두를 한 번에
    같은 값으로 맞추는 빠른 단축키다. 토요일 값은 더 이상 이 화면에서 쓰이지
    않지만(당직 캘린더가 대신함) 스키마상 NOT NULL이라 9~15시로 채워 둔다. */
const SHIFT_PRESETS = {
  morning: {
    label: "오전조 (9~17시)",
    hours: { weekdayStarts: [9, 9, 9, 9, 9], weekdayEnds: [17, 17, 17, 17, 17], saturdayStart: 9, saturdayEnd: 15 },
  },
  afternoon: {
    label: "오후조 (14~22시)",
    hours: { weekdayStarts: [14, 14, 14, 14, 14], weekdayEnds: [22, 22, 22, 22, 22], saturdayStart: 9, saturdayEnd: 15 },
  },
} as const satisfies Record<string, { label: string; hours: CoachWorkingHours }>;

type ShiftKey = keyof typeof SHIFT_PRESETS;

// 요일 하나를 고를 때는 오전/오후 조 대신 "전체"(스튜디오 영업시간 9~22시
// 그대로, 즉 그 요일은 제한 없음)도 고를 수 있다.
const DAY_SHIFT_HOURS = {
  full: [9, 22],
  morning: [9, 17],
  afternoon: [14, 22],
} as const satisfies Record<string, [number, number]>;

type DayShiftKey = keyof typeof DAY_SHIFT_HOURS;

const DAY_SHIFT_LABELS: Record<DayShiftKey, string> = {
  full: "전체",
  morning: "오전",
  afternoon: "오후",
};

const WEEKDAY_SHIFT_LABELS = ["월", "화", "수", "목", "금"];

function detectShift(hours: CoachWorkingHours | undefined): ShiftKey | null {
  if (!hours) return null;
  for (const key of Object.keys(SHIFT_PRESETS) as ShiftKey[]) {
    const preset = SHIFT_PRESETS[key].hours;
    if (
      hours.weekdayStarts.join(",") === preset.weekdayStarts.join(",") &&
      hours.weekdayEnds.join(",") === preset.weekdayEnds.join(",")
    ) {
      return key;
    }
  }
  return null;
}

function detectDayShift(start: number, end: number): DayShiftKey {
  for (const key of Object.keys(DAY_SHIFT_HOURS) as DayShiftKey[]) {
    const [s, e] = DAY_SHIFT_HOURS[key];
    if (s === start && e === end) return key;
  }
  return "full";
}

/** 코치 한 명의 근무 조(오전/오후)를 고르는 위젯. 클릭하는 즉시 저장된다.
    코치 관리 섹션의 코치별 행 안에 인라인으로 들어가므로 이름은 표시하지
    않는다. 위쪽은 월~금 전체를 한 번에 맞추는 단축 버튼, 아래쪽은 요일마다
    따로 고를 수 있는 선택지다(예: 월·수·금은 오전, 화·목은 오후). saved가
    없으면(코치가 아직 근무시간 제한이 없는 상태) 모든 요일이 "전체"로 보인다. */
function ShiftPresetPicker({
  saved,
  onSelect,
  onClear,
}: {
  saved: CoachWorkingHours | undefined;
  onSelect: (hours: CoachWorkingHours) => void;
  onClear: () => void;
}) {
  const current = detectShift(saved);
  const weekdayStarts = saved?.weekdayStarts ?? Array(5).fill(DAY_SHIFT_HOURS.full[0]);
  const weekdayEnds = saved?.weekdayEnds ?? Array(5).fill(DAY_SHIFT_HOURS.full[1]);
  const saturdayStart = saved?.saturdayStart ?? SHIFT_PRESETS.morning.hours.saturdayStart;
  const saturdayEnd = saved?.saturdayEnd ?? SHIFT_PRESETS.morning.hours.saturdayEnd;

  function setDay(index: number, key: DayShiftKey) {
    const [start, end] = DAY_SHIFT_HOURS[key];
    const nextStarts = [...weekdayStarts];
    const nextEnds = [...weekdayEnds];
    nextStarts[index] = start;
    nextEnds[index] = end;
    onSelect({ weekdayStarts: nextStarts, weekdayEnds: nextEnds, saturdayStart, saturdayEnd });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-ink/40">근무 조(전체 적용)</span>
        <div className="flex gap-1.5 flex-wrap">
          {(Object.keys(SHIFT_PRESETS) as ShiftKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(SHIFT_PRESETS[key].hours)}
              className={[
                "rounded-full border px-3.5 py-1.5 text-xs font-medium transition",
                current === key
                  ? "bg-ink text-white border-ink"
                  : "border-line text-ink/60 hover:bg-bone",
              ].join(" ")}
            >
              {SHIFT_PRESETS[key].label}
            </button>
          ))}
        </div>
        {saved && (
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] text-ink/40 hover:text-coral"
          >
            제한 없음으로 초기화
          </button>
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-wrap pl-0.5">
        <span className="text-[11px] text-ink/40">요일별</span>
        {WEEKDAY_SHIFT_LABELS.map((label, i) => (
          <label key={i} className="flex items-center gap-1 text-[11px] text-ink/50">
            {label}
            <select
              value={detectDayShift(weekdayStarts[i], weekdayEnds[i])}
              onChange={(e) => setDay(i, e.target.value as DayShiftKey)}
              className="rounded-md border border-line bg-white px-1 py-0.5 text-[11px] outline-none focus:border-coral"
            >
              {(Object.keys(DAY_SHIFT_HOURS) as DayShiftKey[]).map((key) => (
                <option key={key} value={key}>
                  {DAY_SHIFT_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}

// ---- 토요일 당직 캘린더 ----

// 스튜디오가 일요일엔 쉬어(당직·휴가 기록이 필요 없음) 캘린더에서 일요일
// 컬럼 자체를 없앤다 — 월~토 6열.
const CALENDAR_WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토"];

/** "YYYY-MM-DD"의 요일(0=월~6=일)을 반환한다. */
function calendarWeekdayOf(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

function daysInCalendarMonth(monthKey: string): string[] {
  const [y, m] = monthKey.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, "0")}`).filter(
    (d) => calendarWeekdayOf(d) !== 6,
  );
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

type DutyOverrideMap = Record<string, { coachId: number | null; coachName: string | null }>;
type BlockedDayMap = Record<string, { coachId: number; coachName: string; memo: string }[]>;
type CoachLeaveMap = Record<
  string,
  { id: number; coachId: number; coachName: string; leaveType: string; direction: string | null; hours: number | null }[]
>;
type PromoPostMap = Record<string, { id: number; coachId: number; coachName: string }[]>;
/** 코치별·휴가유형별 "올해" 누적 사용 횟수. 연 단위 한도(연속 휴가·병가·생일휴가
    등)는 보고 있는 달의 leaves만으로는 알 수 없어서 별도로 내려받는다. */
type LeaveYearCounts = Record<number, Record<string, number>>;

/** 휴가 표시 문구를 만든다. 단축근무는 "단축근무(출근 지연 2시간)"처럼 방향·시간을 덧붙인다. */
function formatLeaveLabel(entry: { leaveType: string; direction: string | null; hours: number | null }): string {
  const base = LEAVE_TYPE_LABELS[entry.leaveType] ?? entry.leaveType;
  if (entry.leaveType === "shortened" && entry.direction && entry.hours) {
    const dirLabel = SHORTENED_LEAVE_DIRECTION_LABELS[entry.direction] ?? entry.direction;
    return `${base}(${dirLabel} ${entry.hours}시간)`;
  }
  return base;
}

/** 코치 한 명의 휴가·포스팅 기록을 날짜 하나에 대해 추가/삭제하는 모달.
    "+기록" 버튼을 눌러 연다. */
function DayDetailModal({
  date,
  coaches,
  leaves,
  posts,
  onClose,
  onAddLeave,
  onRemoveLeave,
  onAddPost,
  onRemovePost,
}: {
  date: string;
  coaches: CoachRow[];
  leaves: CoachLeaveMap[string];
  posts: PromoPostMap[string];
  onClose: () => void;
  onAddLeave: (
    coachId: number,
    leaveType: LeaveTypeValue,
    direction: ShortenedLeaveDirection | null,
    hours: number | null,
    overridePassword?: string,
  ) => Promise<{ ok: boolean; error?: string; needsOverride?: boolean }>;
  onRemoveLeave: (id: number) => void;
  onAddPost: (coachId: number) => void;
  onRemovePost: (id: number) => void;
}) {
  const [leaveCoachId, setLeaveCoachId] = useState(coaches[0]?.id ?? 0);
  const [leaveType, setLeaveType] = useState<LeaveTypeValue>(LEAVE_TYPE_OPTIONS[0].value);
  const [shortenedDirection, setShortenedDirection] = useState<ShortenedLeaveDirection>(
    SHORTENED_LEAVE_DIRECTION_OPTIONS[0].value,
  );
  const [shortenedHours, setShortenedHours] = useState(SHORTENED_LEAVE_HOUR_OPTIONS[0]);
  const [postCoachId, setPostCoachId] = useState(coaches[0]?.id ?? 0);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [needsOverride, setNeedsOverride] = useState(false);
  const [overridePassword, setOverridePassword] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [, m, d] = date.split("-").map(Number);

  async function submitLeave() {
    setSubmittingLeave(true);
    const result = await onAddLeave(
      leaveCoachId,
      leaveType,
      leaveType === "shortened" ? shortenedDirection : null,
      leaveType === "shortened" ? shortenedHours : null,
      needsOverride ? overridePassword : undefined,
    );
    setSubmittingLeave(false);
    if (result.ok) {
      setLeaveError(null);
      setNeedsOverride(false);
      setOverridePassword("");
    } else {
      setLeaveError(result.error ?? "휴가 등록에 실패했습니다.");
      setNeedsOverride(!!result.needsOverride);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-base">
            {m}월 {d}일
          </h3>
          <button type="button" onClick={onClose} className="text-sm text-ink/40 hover:text-ink">
            닫기
          </button>
        </div>

        <div className="mb-5">
          <p className="mb-2 text-xs font-medium text-ink/60">휴가</p>
          <div className="mb-2 space-y-1.5">
            {leaves.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900"
              >
                <span>
                  {l.coachName} · {formatLeaveLabel(l)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveLeave(l.id)}
                  className="text-red-400 hover:underline"
                >
                  삭제
                </button>
              </div>
            ))}
            {leaves.length === 0 && <p className="text-xs text-ink/30">등록된 휴가가 없어요.</p>}
          </div>
          {coaches.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex gap-1.5">
                <select
                  value={leaveCoachId}
                  onChange={(e) => setLeaveCoachId(Number(e.target.value))}
                  className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                >
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveTypeValue)}
                  className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                >
                  {LEAVE_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              {leaveType === "shortened" && (
                <div className="flex gap-1.5">
                  <select
                    value={shortenedDirection}
                    onChange={(e) => setShortenedDirection(e.target.value as ShortenedLeaveDirection)}
                    className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                  >
                    {SHORTENED_LEAVE_DIRECTION_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shortenedHours}
                    onChange={(e) => setShortenedHours(Number(e.target.value))}
                    className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                  >
                    {SHORTENED_LEAVE_HOUR_OPTIONS.map((h) => (
                      <option key={h} value={h}>
                        {h}시간
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {leaveError && <p className="text-xs text-coral">{leaveError}</p>}
              {needsOverride && (
                <input
                  type="password"
                  value={overridePassword}
                  onChange={(e) => setOverridePassword(e.target.value)}
                  placeholder="대표 승인 비밀번호"
                  className="w-full rounded-lg border border-coral/50 px-2 py-1.5 text-xs outline-none focus:border-coral"
                />
              )}
              <button
                type="button"
                onClick={submitLeave}
                disabled={submittingLeave}
                className="w-full rounded-lg bg-ink px-3 py-1.5 text-xs text-white transition hover:bg-coral disabled:opacity-50"
              >
                {submittingLeave
                  ? "처리 중..."
                  : needsOverride
                    ? "대표 승인으로 강행 등록"
                    : "휴가 추가"}
              </button>
            </div>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-ink/60">홍보 포스팅</p>
          <div className="mb-2 space-y-1.5">
            {posts.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900"
              >
                <span>{p.coachName} · 포스팅 완료</span>
                <button
                  type="button"
                  onClick={() => onRemovePost(p.id)}
                  className="text-red-400 hover:underline"
                >
                  삭제
                </button>
              </div>
            ))}
            {posts.length === 0 && <p className="text-xs text-ink/30">등록된 포스팅이 없어요.</p>}
          </div>
          {coaches.length > 0 && (
            <div className="flex gap-1.5">
              <select
                value={postCoachId}
                onChange={(e) => setPostCoachId(Number(e.target.value))}
                className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
              >
                {coaches.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onAddPost(postCoachId)}
                className="shrink-0 rounded-lg bg-ink px-3 text-xs text-white transition hover:bg-coral"
              >
                추가
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 토요일·공휴일마다 당직 코치를 배정하고, 코치별 휴가·홍보 포스팅 기록을
    함께 관리하는 월별 캘린더. 스케줄표의 "수업 불가" 표시(휴가)도 함께
    보여줘 당직 배정할 때 참고할 수 있게 한다. */
function DutyCalendar({
  coaches,
  holidays,
  initialMonth,
  initialOverrides,
  initialBlockedDays,
  initialCoachLeaves,
  initialLeaveYearCounts,
  initialPromoPosts,
}: {
  coaches: CoachRow[];
  /** 당직 배정 가능한 날짜(토요일 외)를 가리기 위한 공휴일 목록. */
  holidays: HolidayRow[];
  initialMonth: string;
  initialOverrides: DutyOverrideMap;
  initialBlockedDays: BlockedDayMap;
  initialCoachLeaves: CoachLeaveMap;
  initialLeaveYearCounts: LeaveYearCounts;
  initialPromoPosts: PromoPostMap;
}) {
  const holidaySet = useMemo(() => new Set(holidays.map((h) => h.holiday_date)), [holidays]);
  const closedHolidaySet = useMemo(
    () => new Set(holidays.filter((h) => h.closed).map((h) => h.holiday_date)),
    [holidays],
  );
  const [month, setMonth] = useState(initialMonth);
  const [overrides, setOverrides] = useState<DutyOverrideMap>(initialOverrides);
  const [blockedDays, setBlockedDays] = useState<BlockedDayMap>(initialBlockedDays);
  const [leaves, setLeaves] = useState<CoachLeaveMap>(initialCoachLeaves);
  const [yearCounts, setYearCounts] = useState<LeaveYearCounts>(initialLeaveYearCounts);
  const [posts, setPosts] = useState<PromoPostMap>(initialPromoPosts);
  const [loading, setLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  async function goToMonth(nextMonth: string) {
    setMonth(nextMonth);
    setLoading(true);
    setCalendarError(null);
    try {
      const res = await fetch(`/api/admin/duty-calendar?month=${nextMonth}`);
      const data = await res.json();
      if (res.ok) {
        setOverrides(data.overrides);
        setBlockedDays(data.blocked);
        setLeaves(data.leaves);
        setYearCounts(data.yearCounts);
        setPosts(data.posts);
      }
    } finally {
      setLoading(false);
    }
  }

  async function assignDuty(date: string, coachId: number | null | undefined) {
    const prevOverrides = overrides;
    const coach = typeof coachId === "number" ? coaches.find((c) => c.id === coachId) : null;
    setOverrides((prev) => {
      const next = { ...prev };
      if (coachId === undefined) delete next[date];
      else next[date] = { coachId, coachName: coach?.name ?? null };
      return next;
    });
    setCalendarError(null);
    const res = await fetch("/api/admin/duty-override", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(coachId === undefined ? { date, clear: true } : { date, coachId }),
    });
    if (!res.ok) {
      setOverrides(prevOverrides);
      const data = await res.json().catch(() => ({}));
      setCalendarError(data.error ?? "당직 지정에 실패했습니다.");
    }
  }

  async function addLeave(
    date: string,
    coachId: number,
    leaveType: LeaveTypeValue,
    direction: ShortenedLeaveDirection | null,
    hours: number | null,
    overridePassword?: string,
  ): Promise<{ ok: boolean; error?: string; needsOverride?: boolean }> {
    const res = await fetch("/api/admin/coach-leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coachId, date, leaveType, direction, hours, overridePassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setLeaves((prev) => ({ ...prev, [date]: [...(prev[date] ?? []), data.entry] }));
      setYearCounts((prev) => ({
        ...prev,
        [coachId]: { ...prev[coachId], [leaveType]: (prev[coachId]?.[leaveType] ?? 0) + 1 },
      }));
      return { ok: true };
    }
    return { ok: false, error: data.error ?? "휴가 등록에 실패했습니다.", needsOverride: !!data.needsOverride };
  }

  async function removeLeave(date: string, id: number) {
    const removed = leaves[date]?.find((l) => l.id === id);
    setLeaves((prev) => ({ ...prev, [date]: (prev[date] ?? []).filter((l) => l.id !== id) }));
    if (removed) {
      setYearCounts((prev) => ({
        ...prev,
        [removed.coachId]: {
          ...prev[removed.coachId],
          [removed.leaveType]: Math.max(0, (prev[removed.coachId]?.[removed.leaveType] ?? 0) - 1),
        },
      }));
    }
    await fetch(`/api/admin/coach-leaves?id=${id}`, { method: "DELETE" });
  }

  async function addPost(date: string, coachId: number) {
    const res = await fetch("/api/admin/promo-posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coachId, date }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setPosts((prev) => ({ ...prev, [date]: [...(prev[date] ?? []), data.entry] }));
    } else {
      setCalendarError(data.error ?? "포스팅 등록에 실패했습니다.");
    }
  }

  async function removePost(date: string, id: number) {
    setPosts((prev) => ({ ...prev, [date]: (prev[date] ?? []).filter((p) => p.id !== id) }));
    await fetch(`/api/admin/promo-posts?id=${id}`, { method: "DELETE" });
  }

  const days = daysInCalendarMonth(month);
  const leadingBlanks = calendarWeekdayOf(days[0]);
  const [year, monthNum] = month.split("-").map(Number);

  // 코치 x 휴가 유형별 사용량(현재 보고 있는 달 기준). 모든 유형이 일수/횟수
  // (entry 개수) 기준 한도라 그대로 개수를 센다.
  const leaveStats = useMemo(() => {
    const counts: Record<number, Record<string, number>> = {};
    for (const entries of Object.values(leaves)) {
      for (const l of entries) {
        const coachCounts = (counts[l.coachId] ??= {});
        coachCounts[l.leaveType] = (coachCounts[l.leaveType] ?? 0) + 1;
      }
    }
    return counts;
  }, [leaves]);

  const postStats = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const entries of Object.values(posts)) {
      for (const p of entries) {
        counts[p.coachId] = (counts[p.coachId] ?? 0) + 1;
      }
    }
    return counts;
  }, [posts]);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => goToMonth(shiftMonthKey(month, -1))}
          className="rounded-full border border-line w-8 h-8 text-sm hover:bg-bone transition"
        >
          ‹
        </button>
        <p className="text-sm font-medium">
          {year}년 {monthNum}월{loading && <span className="text-ink/30"> · 불러오는 중</span>}
        </p>
        <button
          type="button"
          onClick={() => goToMonth(shiftMonthKey(month, 1))}
          className="rounded-full border border-line w-8 h-8 text-sm hover:bg-bone transition"
        >
          ›
        </button>
      </div>
      <div className="grid grid-cols-6 gap-1 text-center text-[11px] text-ink/40 mb-1">
        {CALENDAR_WEEKDAY_LABELS.map((label) => (
          <div key={label}>{label}</div>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1">
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {days.map((d) => {
          const isSaturday = calendarWeekdayOf(d) === 5;
          const isHoliday = holidaySet.has(d);
          const isClosedHoliday = closedHolidaySet.has(d);
          const isDutyDay = (isSaturday || isHoliday) && !isClosedHoliday;
          const dayNum = Number(d.split("-")[2]);
          const duty = overrides[d];
          const blockedToday = blockedDays[d] ?? [];
          const leavesToday = leaves[d] ?? [];
          const postsToday = posts[d] ?? [];
          return (
            <div
              key={d}
              className={[
                "rounded-lg border p-1.5 min-h-[62px] flex flex-col gap-1",
                isClosedHoliday
                  ? "border-line/50 bg-ink/[0.03]"
                  : isDutyDay
                    ? "border-coral/30 bg-coral/[0.03]"
                    : "border-line/50",
              ].join(" ")}
            >
              <span className="text-[11px] text-ink/50">
                {dayNum}
                {isClosedHoliday && <span className="text-ink/40 ml-0.5">휴무</span>}
                {isHoliday && !isSaturday && !isClosedHoliday && (
                  <span className="text-coral ml-0.5">공휴일</span>
                )}
              </span>
              {isDutyDay && (
                <select
                  value={duty?.coachId ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    assignDuty(d, v === "" ? undefined : Number(v));
                  }}
                  className="w-full min-w-0 rounded border border-line/70 bg-white px-1 py-0.5 text-[10px] outline-none focus:border-coral"
                >
                  <option value="">미배정</option>
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              {blockedToday.map((b, i) => (
                <span
                  key={`b${i}`}
                  title={b.memo}
                  className="truncate rounded bg-slate-200 px-1 py-0.5 text-[9px] text-slate-700"
                >
                  {b.coachName} · {b.memo || "휴가"}
                </span>
              ))}
              {leavesToday.map((l) => (
                <span
                  key={`l${l.id}`}
                  title={formatLeaveLabel(l)}
                  className="truncate rounded bg-amber-100 px-1 py-0.5 text-[9px] text-amber-800"
                >
                  {l.coachName} · {formatLeaveLabel(l)}
                </span>
              ))}
              {postsToday.map((p) => (
                <span
                  key={`p${p.id}`}
                  className="truncate rounded bg-sky-100 px-1 py-0.5 text-[9px] text-sky-800"
                >
                  {p.coachName} · 포스팅
                </span>
              ))}
              <button
                type="button"
                onClick={() => setSelectedDate(d)}
                className="mt-auto text-left text-[9px] text-ink/30 hover:text-coral"
              >
                + 기록
              </button>
            </div>
          );
        })}
      </div>
      {calendarError && <p className="text-sm text-coral mt-3">{calendarError}</p>}

      <div className="mt-6 border-t border-line/50 pt-4">
        <p className="mb-2 text-xs font-medium text-ink/60">
          {year}년 {monthNum}월 통계 · 월 단위 한도는 이번달, 연 단위 한도는 {year}년 전체 사용량이에요
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-[480px] text-xs">
            <thead>
              <tr className="text-ink/40">
                <th className="py-1.5 pr-2 text-left font-medium whitespace-nowrap">코치</th>
                {LEAVE_TYPE_OPTIONS.map((o) => (
                  <th key={o.value} className="px-2 py-1.5 text-center font-medium whitespace-nowrap">
                    <p>{o.label}</p>
                    <p className="font-normal text-ink/30">{o.limitLabel}</p>
                    <p className="font-normal text-ink/25">
                      ({o.limitPeriod === "year" ? `${year}년 누적` : "이번달"})
                    </p>
                  </th>
                ))}
                <th className="py-1.5 pl-2 text-center font-medium whitespace-nowrap">포스팅</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/40">
              {coaches.map((c) => (
                <tr key={c.id}>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{c.name}</td>
                  {LEAVE_TYPE_OPTIONS.map((o) => {
                    const amount =
                      o.limitPeriod === "year"
                        ? (yearCounts[c.id]?.[o.value] ?? 0)
                        : (leaveStats[c.id]?.[o.value] ?? 0);
                    const unit = o.value === "shortened" ? "회" : "일";
                    return (
                      <td
                        key={o.value}
                        className={[
                          "px-2 py-1.5 text-center whitespace-nowrap",
                          amount > 0 ? "font-medium text-amber-800" : "text-ink/25",
                        ].join(" ")}
                      >
                        {amount > 0 ? `${amount}${unit}` : "-"}
                      </td>
                    );
                  })}
                  <td
                    className={[
                      "py-1.5 pl-2 text-center whitespace-nowrap",
                      (postStats[c.id] ?? 0) > 0 ? "font-medium text-sky-800" : "text-ink/25",
                    ].join(" ")}
                  >
                    {(postStats[c.id] ?? 0) > 0 ? `${postStats[c.id]}회` : "-"}
                  </td>
                </tr>
              ))}
              {coaches.length === 0 && (
                <tr>
                  <td colSpan={LEAVE_TYPE_OPTIONS.length + 2} className="py-2 text-center text-ink/30">
                    재직 중인 코치가 없어요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {LEAVE_RULE_GROUPS.map((ruleLabel) => (
          <div key={ruleLabel} className="mt-5">
            <p className="mb-2 text-xs font-medium text-ink/60">휴가 규정({ruleLabel})</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <thead>
                  <tr className="text-left text-ink/40 border-b border-line/50">
                    <th className="py-1.5 pr-2 font-medium">구분</th>
                    <th className="px-2 py-1.5 font-medium">한도</th>
                    <th className="px-2 py-1.5 font-medium">신청 시기</th>
                    <th className="px-2 py-1.5 font-medium">급여</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/40">
                  {LEAVE_TYPE_OPTIONS.filter((o) => o.ruleLabel === ruleLabel).map((o) => (
                    <tr key={o.value}>
                      <td className="py-1.5 pr-2 whitespace-nowrap">{o.label}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{o.limitLabel}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{o.noticeLabel}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{o.payLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {selectedDate && (
        <DayDetailModal
          date={selectedDate}
          coaches={coaches}
          leaves={leaves[selectedDate] ?? []}
          posts={posts[selectedDate] ?? []}
          onClose={() => setSelectedDate(null)}
          onAddLeave={(coachId, leaveType, direction, hours, overridePassword) =>
            addLeave(selectedDate, coachId, leaveType, direction, hours, overridePassword)
          }
          onRemoveLeave={(id) => removeLeave(selectedDate, id)}
          onAddPost={(coachId) => addPost(selectedDate, coachId)}
          onRemovePost={(id) => removePost(selectedDate, id)}
        />
      )}
    </div>
  );
}

export function SettingsView({
  initialCoaches,
  initialHolidays,
  memberCounts,
  buildId,
  initialDevices,
  currentDeviceId,
  initialDutyMonth,
  initialDutyOverrides,
  initialBlockedDays,
  initialCoachLeaves,
  initialLeaveYearCounts,
  initialPromoPosts,
  initialRecurringEvents,
  initialSettingsMemos,
  initialCoachWorkingHours,
  initialNotices,
  initialEvents,
  initialSmsTemplates,
  origin,
}: {
  initialCoaches: CoachRow[];
  initialHolidays: HolidayRow[];
  memberCounts: Record<number, number>;
  buildId: string;
  initialDevices: AdminDeviceRow[];
  currentDeviceId: string | null;
  initialDutyMonth: string;
  initialDutyOverrides: DutyOverrideMap;
  initialBlockedDays: BlockedDayMap;
  initialCoachLeaves: CoachLeaveMap;
  initialLeaveYearCounts: LeaveYearCounts;
  initialPromoPosts: PromoPostMap;
  initialRecurringEvents: RecurringEventRow[];
  initialSettingsMemos: SettingsMemoRow[];
  initialCoachWorkingHours: Record<number, CoachWorkingHours>;
  initialNotices: NoticeRow[];
  initialEvents: NoticeRow[];
  initialSmsTemplates: Record<SmsTemplateKey, string>;
  origin: string;
}) {
  const [coaches, setCoaches] = useState(initialCoaches);
  // 퇴사 처리(active=false) 후 한 달 넘게 재직 전환을 하지 않은 코치는 목록에서
  // 이름만 숨긴다 — 급여·스케줄 등 과거 기록은 삭제되지 않고 그대로 남는다.
  const visibleCoaches = coaches.filter(
    (c) => c.active || !c.deactivated_at || !isMoreThanDaysAgo(c.deactivated_at, 30),
  );
  const [holidays, setHolidays] = useState(initialHolidays);
  const [coachWorkingHours, setCoachWorkingHours] = useState(initialCoachWorkingHours);
  const [newCoachName, setNewCoachName] = useState("");
  const [newCoachPhone, setNewCoachPhone] = useState("");
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayName, setNewHolidayName] = useState("");
  const [newHolidayClosed, setNewHolidayClosed] = useState(false);
  const [recurringEvents, setRecurringEvents] = useState(initialRecurringEvents);
  const [newEventName, setNewEventName] = useState("");
  const [newEventCycle, setNewEventCycle] = useState<RecurringEventCycle>("monthly");
  const [newEventDay, setNewEventDay] = useState(1);
  const [newEventDayOfWeek, setNewEventDayOfWeek] = useState(1);
  // null이면 매달/분기 일정을 날짜(newEventDay)로, 숫자면 "N째주 요일"
  // (이 값 + newEventDayOfWeek)로 만든다. 매주/격주에서는 쓰지 않는다.
  const [newEventWeekOfMonth, setNewEventWeekOfMonth] = useState<number | null>(null);
  const [newEventStartHour, setNewEventStartHour] = useState(12);
  const [newEventEndHour, setNewEventEndHour] = useState(14);
  const [newEventAsMemo, setNewEventAsMemo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveCoachWorkingHours(coachId: number, hours: CoachWorkingHours) {
    const invalidWeekday = hours.weekdayStarts.some((h, i) => h >= hours.weekdayEnds[i]);
    if (invalidWeekday || hours.saturdayStart >= hours.saturdayEnd) {
      setError("종료 시각은 시작 시각보다 늦어야 해요.");
      return;
    }
    setError(null);
    setCoachWorkingHours((prev) => ({ ...prev, [coachId]: hours }));
    await fetch("/api/admin/coach-working-hours", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coachId, ...hours }),
    });
  }

  async function clearCoachWorkingHours(coachId: number) {
    setCoachWorkingHours((prev) => {
      const next = { ...prev };
      delete next[coachId];
      return next;
    });
    await fetch("/api/admin/coach-working-hours", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coachId, clear: true }),
    });
  }

  async function addCoach() {
    if (!newCoachName.trim()) return;
    setError(null);
    const res = await fetch("/api/admin/coaches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCoachName.trim(), phone: newCoachPhone.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "코치 등록에 실패했습니다.");
      return;
    }
    setCoaches((prev) => [...prev, data.coach]);
    setNewCoachName("");
    setNewCoachPhone("");
  }

  async function updateCoachPhone(id: number, phone: string) {
    setCoaches((prev) => prev.map((c) => (c.id === id ? { ...c, phone } : c)));
    await fetch(`/api/admin/coaches/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
  }

  async function updateCoachBirthday(id: number, birthday: string) {
    setCoaches((prev) => prev.map((c) => (c.id === id ? { ...c, birthday } : c)));
    await fetch(`/api/admin/coaches/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ birthday }),
    });
  }

  async function updateCoachEmployment(
    id: number,
    patch: Partial<Pick<CoachRow, "employment_type" | "hired_at" | "is_team_lead">>,
  ) {
    setCoaches((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    await fetch(`/api/admin/coaches/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employmentType: patch.employment_type,
        hiredAt: patch.hired_at,
        isTeamLead: patch.is_team_lead,
      }),
    });
  }

  async function toggleCoach(coach: CoachRow) {
    if (coach.active) {
      const activeMembers = memberCounts[coach.id] ?? 0;
      const confirmMessage =
        activeMembers > 0
          ? `${coach.name} 코치에게 배정된 활성 회원이 ${activeMembers}명 있어요. 퇴사 처리해도 회원 담당은 자동으로 바뀌지 않으니, 회원 관리에서 먼저 담당 코치를 변경하는 걸 추천해요. 그래도 퇴사 처리할까요?`
          : `${coach.name} 코치를 퇴사 처리할까요? 스케줄표에서 컬럼이 사라지고, 새 회원 등록 시 선택할 수 없게 돼요.`;
      if (!confirm(confirmMessage)) return;
    }
    await fetch(`/api/admin/coaches/${coach.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !coach.active }),
    });
    setCoaches((prev) =>
      prev.map((c) => (c.id === coach.id ? { ...c, active: !c.active } : c)),
    );
  }

  async function addHoliday() {
    if (!newHolidayDate || !newHolidayName.trim()) {
      setError("날짜와 이름을 모두 입력해주세요.");
      return;
    }
    setError(null);
    const res = await fetch("/api/admin/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: newHolidayDate,
        name: newHolidayName.trim(),
        closed: newHolidayClosed,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "공휴일 추가에 실패했습니다.");
      return;
    }
    setHolidays((prev) =>
      [
        ...prev.filter((h) => h.holiday_date !== newHolidayDate),
        { holiday_date: newHolidayDate, name: newHolidayName.trim(), closed: newHolidayClosed },
      ].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
    );
    setNewHolidayDate("");
    setNewHolidayName("");
    setNewHolidayClosed(false);
  }

  async function removeHoliday(date: string) {
    await fetch(`/api/admin/holidays?date=${date}`, { method: "DELETE" });
    setHolidays((prev) => prev.filter((h) => h.holiday_date !== date));
  }

  async function toggleHolidayClosed(h: HolidayRow) {
    const closed = !h.closed;
    setHolidays((prev) =>
      prev.map((row) => (row.holiday_date === h.holiday_date ? { ...row, closed } : row)),
    );
    const res = await fetch("/api/admin/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: h.holiday_date, name: h.name, closed }),
    });
    if (!res.ok) {
      setHolidays((prev) =>
        prev.map((row) => (row.holiday_date === h.holiday_date ? { ...row, closed: h.closed } : row)),
      );
      setError("공휴일 수정에 실패했습니다.");
    }
  }

  async function addRecurringEvent() {
    if (!newEventName.trim()) {
      setError("정기 일정 이름을 입력해주세요.");
      return;
    }
    if (newEventStartHour >= newEventEndHour) {
      setError("종료 시각은 시작 시각보다 늦어야 해요.");
      return;
    }
    setError(null);
    const res = await fetch("/api/admin/recurring-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newEventName.trim(),
        cycle: newEventCycle,
        ...(WEEKLY_CYCLES.has(newEventCycle)
          ? { dayOfWeek: newEventDayOfWeek }
          : newEventWeekOfMonth != null
            ? { weekOfMonth: newEventWeekOfMonth, dayOfWeek: newEventDayOfWeek }
            : { dayOfMonth: newEventDay }),
        startHour: newEventStartHour,
        endHour: newEventEndHour,
        asMemo: newEventAsMemo,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "정기 일정 등록에 실패했습니다.");
      return;
    }
    setRecurringEvents((prev) => [...prev, data.event]);
    setNewEventName("");
    setNewEventCycle("monthly");
    setNewEventDay(1);
    setNewEventDayOfWeek(1);
    setNewEventWeekOfMonth(null);
    setNewEventStartHour(12);
    setNewEventEndHour(14);
    setNewEventAsMemo(false);
  }

  async function patchRecurringEvent(
    id: number,
    patch: Partial<{
      name: string;
      cycle: RecurringEventCycle;
      dayOfMonth: number;
      dayOfWeek: number;
      weekOfMonth: number | null;
      startHour: number;
      endHour: number;
      enabled: boolean;
      asMemo: boolean;
    }>,
  ) {
    setRecurringEvents((prev) =>
      prev.map((e) =>
        e.id === id
          ? {
              ...e,
              ...(patch.name !== undefined && { name: patch.name }),
              ...(patch.cycle !== undefined && { cycle: patch.cycle }),
              ...(patch.dayOfMonth !== undefined && { day_of_month: patch.dayOfMonth }),
              ...(patch.dayOfWeek !== undefined && { day_of_week: patch.dayOfWeek }),
              ...(patch.weekOfMonth !== undefined && { week_of_month: patch.weekOfMonth }),
              ...(patch.startHour !== undefined && { start_hour: patch.startHour }),
              ...(patch.endHour !== undefined && { end_hour: patch.endHour }),
              ...(patch.enabled !== undefined && { enabled: patch.enabled }),
              ...(patch.asMemo !== undefined && { as_memo: patch.asMemo }),
            }
          : e,
      ),
    );
    await fetch(`/api/admin/recurring-events/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  }

  async function removeRecurringEvent(id: number) {
    setRecurringEvents((prev) => prev.filter((e) => e.id !== id));
    await fetch(`/api/admin/recurring-events/${id}`, { method: "DELETE" });
  }

  const SECTION_LINKS = [
    { href: "#coach-management", label: "코치 관리" },
    { href: "#schedule-widget", label: "스케줄 위젯" },
    { href: "#duty-calendar", label: "당직 캘린더" },
    { href: "#holidays", label: "공휴일" },
    { href: "#notices", label: "공지·이벤트" },
    { href: "#recurring-events", label: "정기 일정" },
    { href: "#sms-templates", label: "문자 문구" },
    { href: "#sms-test", label: "문자 테스트" },
    { href: "#sync-diagnostics", label: "동기화 진단" },
    { href: "#memo-pad", label: "메모장" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/40 -mt-2">
        {SECTION_LINKS.map((link) => (
          <a key={link.href} href={link.href} className="hover:text-coral transition">
            {link.label}
          </a>
        ))}
      </div>

      <section id="coach-management" className="rounded-2xl bg-white border border-line/60 shadow-sm p-6">
        <h2 className="font-display text-lg mb-1">코치 관리</h2>
        <p className="text-xs text-ink/50 mb-4">
          지금은 신종수 코치 1명이지만, 나중에 코치가 추가되면 여기서 등록해주세요. 등록하는
          즉시 스케줄표에 컬럼이 생깁니다. 근무 조(오전조 9~17시 · 오후조 14~22시)를
          지정하면 스케줄표에서 그 시간 외 칸이 회색으로 표시돼요(예약 자체가 막히진
          않아요). 지정하지 않으면 스튜디오 영업시간 전체가 근무시간으로 취급되고,
          토요일·공휴일 근무는 아래 당직 캘린더에서 별도로 배정합니다.
        </p>
        <div className="divide-y divide-line/50">
          {visibleCoaches.map((c) => (
            <div key={c.id} className="py-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm">{c.name}</span>
                  <span
                    className={[
                      "rounded-full px-2 py-0.5 text-[11px]",
                      c.active ? "bg-sage/10 text-sage" : "bg-line/40 text-ink/40",
                    ].join(" ")}
                  >
                    {c.active ? "재직 중" : "퇴사함"}
                  </span>
                  {c.active && (memberCounts[c.id] ?? 0) > 0 && (
                    <span className="text-[11px] text-ink/40">
                      담당 {memberCounts[c.id]}명
                    </span>
                  )}
                  <input
                    defaultValue={c.phone}
                    placeholder="010-0000-0000"
                    onBlur={(e) => updateCoachPhone(c.id, e.target.value.trim())}
                    className="w-40 rounded-lg border border-line px-2.5 py-1 text-xs outline-none focus:border-coral"
                  />
                  <span className="flex items-center gap-1 text-[11px] text-ink/40">
                    생일
                    <input
                      type="date"
                      defaultValue={c.birthday}
                      onChange={(e) => updateCoachBirthday(c.id, e.target.value)}
                      className="rounded-lg border border-line px-2 py-1 text-xs outline-none focus:border-coral"
                    />
                  </span>
                </div>
                <button
                  onClick={() => toggleCoach(c)}
                  className={[
                    "shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs border transition",
                    c.active
                      ? "border-coral/40 text-coral hover:bg-coral/5"
                      : "border-sage/50 text-sage hover:bg-sage/10",
                  ].join(" ")}
                >
                  {c.active ? "퇴사 처리" : "재직으로 전환"}
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap pl-0.5 pt-1 border-t border-line/30">
                <span className="text-[11px] text-ink/40">급여 계산용</span>
                <select
                  value={c.employment_type}
                  onChange={(e) =>
                    updateCoachEmployment(c.id, {
                      employment_type: e.target.value as EmploymentType,
                    })
                  }
                  className="rounded-lg border border-line px-2 py-1 text-xs outline-none focus:border-coral"
                >
                  {(Object.keys(EMPLOYMENT_TYPE_LABEL) as EmploymentType[]).map((type) => (
                    <option key={type} value={type}>
                      {EMPLOYMENT_TYPE_LABEL[type]}
                    </option>
                  ))}
                </select>
                <span className="flex items-center gap-1 text-[11px] text-ink/40">
                  입사일
                  <input
                    type="date"
                    defaultValue={c.hired_at}
                    onChange={(e) => updateCoachEmployment(c.id, { hired_at: e.target.value })}
                    className="rounded-lg border border-line px-2 py-1 text-xs outline-none focus:border-coral"
                  />
                </span>
              </div>
              {c.active && (
                <ShiftPresetPicker
                  saved={coachWorkingHours[c.id]}
                  onSelect={(hours) => saveCoachWorkingHours(c.id, hours)}
                  onClear={() => clearCoachWorkingHours(c.id)}
                />
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 mt-4">
          <input
            value={newCoachName}
            onChange={(e) => setNewCoachName(e.target.value)}
            placeholder="새 코치 이름"
            className="flex-1 min-w-0 rounded-lg border border-line px-3.5 py-2 text-sm outline-none focus:border-coral"
          />
          <input
            value={newCoachPhone}
            onChange={(e) => setNewCoachPhone(e.target.value)}
            placeholder="연락처 (예: 010-0000-0000)"
            className="flex-1 min-w-0 rounded-lg border border-line px-3.5 py-2 text-sm outline-none focus:border-coral"
          />
          <button
            onClick={addCoach}
            className="shrink-0 whitespace-nowrap rounded-full bg-ink text-white px-4 py-2 text-sm hover:bg-coral transition"
          >
            추가
          </button>
        </div>
      </section>

      <ScheduleWidgetSection origin={origin} coaches={visibleCoaches.filter((c) => c.active)} />

      <section id="duty-calendar" className="rounded-2xl bg-white border border-line/60 shadow-sm p-6">
        <h2 className="font-display text-lg mb-1">당직 · 휴가 · 홍보 포스팅 캘린더</h2>
        <p className="text-xs text-ink/50 mb-4">
          토요일과 공휴일(아래 공휴일 관리에 등록된 날)마다 당직 코치 한 명을
          배정하세요(9~15시 고정 근무). 같은 코치가 한 달에 두 번째 이상 당직을
          서면 그날 수업 전체가 급여 계산에서 시간외수당 대상으로 자동 반영돼요
          — 1회차까지는 정직원 역할이에요. 날짜 칸의 &quot;+ 기록&quot;을 누르면
          코치별 휴가(단축근무 · 휴무 · 연속 휴가 · 병가 · 생일휴가)와 정직원의
          블로그·인스타그램 홍보 포스팅(2주 1회) 기록을 남길 수 있어요 — 당직
          배정 시 참고하세요.
        </p>
        <DutyCalendar
          coaches={coaches.filter((c) => c.active)}
          holidays={holidays}
          initialMonth={initialDutyMonth}
          initialOverrides={initialDutyOverrides}
          initialBlockedDays={initialBlockedDays}
          initialCoachLeaves={initialCoachLeaves}
          initialLeaveYearCounts={initialLeaveYearCounts}
          initialPromoPosts={initialPromoPosts}
        />
      </section>

      <section id="holidays" className="rounded-2xl bg-white border border-line/60 shadow-sm p-6">
        <h2 className="font-display text-lg mb-1">공휴일 관리</h2>
        <p className="text-xs text-ink/50 mb-4">
          기본은 토요일과 동일하게 9~15시로 단축 운영되는 날입니다. &quot;완전 휴무&quot;를
          체크하면 그날은 일요일처럼 아예 영업하지 않아요(설날·추석 연휴는 기본 체크되어
          있어요). 2026·2027년 공휴일이 기본으로 들어있지만, 설날·부처님오신날·추석처럼
          음력 기반 날짜는 추정치이니 정확한 날짜로 확인 후 조정해주세요.
        </p>
        <div className="divide-y divide-line/50 max-h-64 overflow-y-auto">
          {holidays.map((h) => (
            <div key={h.holiday_date} className="flex items-center justify-between py-2 text-sm gap-2">
              <span className="min-w-0 truncate">
                {h.holiday_date} · {h.name}
              </span>
              <span className="flex items-center gap-3 shrink-0">
                <label className="flex items-center gap-1.5 text-xs text-ink/60">
                  <input
                    type="checkbox"
                    checked={h.closed}
                    onChange={() => toggleHolidayClosed(h)}
                    className="accent-coral"
                  />
                  완전 휴무
                </label>
                <button
                  onClick={() => removeHoliday(h.holiday_date)}
                  className="text-xs text-red-400 hover:underline"
                >
                  삭제
                </button>
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 mt-4 items-stretch sm:items-center">
          <input
            type="date"
            value={newHolidayDate}
            onChange={(e) => setNewHolidayDate(e.target.value)}
            className="w-full sm:w-auto min-w-0 rounded-lg border border-line px-3.5 py-2 text-sm outline-none focus:border-coral"
          />
          <input
            value={newHolidayName}
            onChange={(e) => setNewHolidayName(e.target.value)}
            placeholder="이름 (예: 대체공휴일)"
            className="flex-1 min-w-0 sm:min-w-[140px] rounded-lg border border-line px-3.5 py-2 text-sm outline-none focus:border-coral"
          />
          <label className="flex items-center gap-1.5 text-xs text-ink/60 shrink-0 px-1">
            <input
              type="checkbox"
              checked={newHolidayClosed}
              onChange={(e) => setNewHolidayClosed(e.target.checked)}
              className="accent-coral"
            />
            완전 휴무
          </label>
          <button
            onClick={addHoliday}
            className="shrink-0 whitespace-nowrap rounded-full bg-ink text-white px-4 py-2 text-sm hover:bg-coral transition"
          >
            추가
          </button>
        </div>
        {error && <p className="text-sm text-coral mt-3">{error}</p>}
      </section>

      <div id="notices">
        <NoticesView initialNotices={initialNotices} initialEvents={initialEvents} />
      </div>

      <section id="recurring-events" className="rounded-2xl bg-white border border-line/60 shadow-sm p-6">
        <h2 className="font-display text-lg mb-1">정기 일정</h2>
        <p className="text-xs text-ink/50 mb-4">
          매주·격주·매달 또는 분기(3·6·9·12월)마다 반복되는 일정이에요. 매주/격주는
          날짜 대신 요일(월~금)을 고르고, 격주는 등록한 날부터 2주에 한 번 돌아와요.
          매달/분기는 날짜 대신 &quot;N째주 요일&quot;(예: 첫째주 수요일, 마지막주
          금요일)로도 고를 수 있고, 이때는 토요일도 선택할 수 있어요. 기본값은 재직
          중인 코치 전원의 스케줄표 시간 칸에 자동으로 잡혀 그 시간엔 다른 예약을
          받을 수 없게 막는 방식이고, &quot;메모&quot;를 체크하면 시간을 막지 않고
          그 날짜의 요일별 메모장에 이름만 한 줄 표시돼요. 날짜가 일요일이거나
          공휴일 관리에 등록된 날이면 자동으로 그다음 평일로 미뤄져요(대체공휴일도
          공휴일 관리에 등록해두면 함께 반영돼요). 매주/격주 요일이나 날짜(숫자)
          방식의 매달/분기 일정은 토요일도 똑같이 미뤄지고, &quot;N째주 요일&quot;
          방식에서 고른 토요일만 예외로 그대로 쓰여요.
        </p>
        <div className="divide-y divide-line/50">
          {recurringEvents.map((ev) => (
            <div key={ev.id} className="py-2.5 flex items-center gap-2 flex-wrap">
              <input
                defaultValue={ev.name}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== ev.name) patchRecurringEvent(ev.id, { name });
                }}
                className="w-28 min-w-0 rounded-lg border border-line px-2.5 py-1.5 text-sm outline-none focus:border-coral"
              />
              <select
                value={ev.cycle}
                onChange={(e) => {
                  const cycle = e.target.value as RecurringEventCycle;
                  // 매달/분기 ↔ 매주/격주로 전환하면 이전엔 쓰지 않던 요일/날짜
                  // 값이 비어 있을 수 있어, 전환 즉시 기본값을 함께 채워 보낸다.
                  // 매주/격주는 요일을 1~5(월~금)만 받으므로, 매달/분기의 "N째주
                  // 요일"에서 토요일(6)을 쓰던 상태로 전환하면 1로 되돌린다.
                  if (WEEKLY_CYCLES.has(cycle)) {
                    const dayOfWeek = ev.day_of_week != null && ev.day_of_week <= 5 ? ev.day_of_week : 1;
                    patchRecurringEvent(ev.id, { cycle, dayOfWeek, weekOfMonth: null });
                  } else {
                    patchRecurringEvent(ev.id, { cycle });
                  }
                }}
                className="rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
              >
                {(Object.keys(CYCLE_LABELS) as RecurringEventCycle[]).map((cycle) => (
                  <option key={cycle} value={cycle}>
                    {CYCLE_LABELS[cycle]}
                  </option>
                ))}
              </select>
              {WEEKLY_CYCLES.has(ev.cycle) ? (
                <select
                  value={ev.day_of_week ?? 1}
                  onChange={(e) => patchRecurringEvent(ev.id, { dayOfWeek: Number(e.target.value) })}
                  className="rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                >
                  {RECURRING_WEEKDAY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}요일
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <select
                    value={ev.week_of_month != null ? "weekday" : "date"}
                    onChange={(e) => {
                      if (e.target.value === "weekday") {
                        patchRecurringEvent(ev.id, {
                          weekOfMonth: ev.week_of_month ?? 1,
                          dayOfWeek: ev.day_of_week ?? 1,
                        });
                      } else {
                        patchRecurringEvent(ev.id, { weekOfMonth: null });
                      }
                    }}
                    className="rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                  >
                    <option value="date">날짜</option>
                    <option value="weekday">요일</option>
                  </select>
                  {ev.week_of_month != null ? (
                    <>
                      <select
                        value={ev.week_of_month}
                        onChange={(e) => patchRecurringEvent(ev.id, { weekOfMonth: Number(e.target.value) })}
                        className="rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                      >
                        {WEEK_OF_MONTH_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={ev.day_of_week ?? 1}
                        onChange={(e) => patchRecurringEvent(ev.id, { dayOfWeek: Number(e.target.value) })}
                        className="rounded-lg border border-line px-2 py-1.5 text-xs outline-none focus:border-coral"
                      >
                        {RECURRING_WEEKDAY_OPTIONS_WITH_SAT.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}요일
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-ink/60">
                      매
                      <input
                        type="number"
                        min={1}
                        max={28}
                        value={ev.day_of_month}
                        onChange={(e) => {
                          const day = Number(e.target.value);
                          if (Number.isInteger(day) && day >= 1 && day <= 28) {
                            patchRecurringEvent(ev.id, { dayOfMonth: day });
                          }
                        }}
                        className="w-12 rounded-lg border border-line px-1.5 py-1.5 text-xs text-center outline-none focus:border-coral"
                      />
                      일
                    </span>
                  )}
                </>
              )}
              <span className="flex items-center gap-1 text-xs text-ink/60">
                <select
                  value={ev.start_hour}
                  onChange={(e) =>
                    patchRecurringEvent(ev.id, { startHour: Number(e.target.value) })
                  }
                  className="rounded-lg border border-line px-1.5 py-1.5 text-xs outline-none focus:border-coral"
                >
                  {HOUR_OPTIONS.slice(0, 24).map((h) => (
                    <option key={h} value={h}>
                      {h}시
                    </option>
                  ))}
                </select>
                ~
                <select
                  value={ev.end_hour}
                  onChange={(e) => patchRecurringEvent(ev.id, { endHour: Number(e.target.value) })}
                  className="rounded-lg border border-line px-1.5 py-1.5 text-xs outline-none focus:border-coral"
                >
                  {HOUR_OPTIONS.slice(1).map((h) => (
                    <option key={h} value={h}>
                      {h}시
                    </option>
                  ))}
                </select>
              </span>
              <label
                className="flex items-center gap-1 text-xs text-ink/60"
                title="체크하면 스케줄표 시간 칸을 막는 대신, 그 날짜의 요일별 메모장에 이름만 한 줄 표시돼요."
              >
                <input
                  type="checkbox"
                  checked={ev.as_memo}
                  onChange={(e) => patchRecurringEvent(ev.id, { asMemo: e.target.checked })}
                />
                메모
              </label>
              <label className="flex items-center gap-1 text-xs text-ink/60">
                <input
                  type="checkbox"
                  checked={ev.enabled}
                  onChange={(e) => patchRecurringEvent(ev.id, { enabled: e.target.checked })}
                />
                사용
              </label>
              <button
                onClick={() => removeRecurringEvent(ev.id)}
                className="ml-auto shrink-0 text-xs text-red-400 hover:underline"
              >
                삭제
              </button>
            </div>
          ))}
          {recurringEvents.length === 0 && (
            <p className="text-sm text-ink/40 py-2.5">등록된 정기 일정이 없어요.</p>
          )}
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 mt-4">
          <input
            value={newEventName}
            onChange={(e) => setNewEventName(e.target.value)}
            placeholder="이름 (예: 스터디)"
            className="flex-1 min-w-0 sm:w-28 rounded-lg border border-line px-3.5 py-2 text-sm outline-none focus:border-coral"
          />
          <select
            value={newEventCycle}
            onChange={(e) => {
              const cycle = e.target.value as RecurringEventCycle;
              setNewEventCycle(cycle);
              if (WEEKLY_CYCLES.has(cycle)) {
                setNewEventWeekOfMonth(null);
                if (newEventDayOfWeek > 5) setNewEventDayOfWeek(1);
              }
            }}
            className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
          >
            {(Object.keys(CYCLE_LABELS) as RecurringEventCycle[]).map((cycle) => (
              <option key={cycle} value={cycle}>
                {CYCLE_LABELS[cycle]}
              </option>
            ))}
          </select>
          {WEEKLY_CYCLES.has(newEventCycle) ? (
            <select
              value={newEventDayOfWeek}
              onChange={(e) => setNewEventDayOfWeek(Number(e.target.value))}
              className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
            >
              {RECURRING_WEEKDAY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}요일
                </option>
              ))}
            </select>
          ) : (
            <>
              <select
                value={newEventWeekOfMonth != null ? "weekday" : "date"}
                onChange={(e) => setNewEventWeekOfMonth(e.target.value === "weekday" ? 1 : null)}
                className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
              >
                <option value="date">날짜</option>
                <option value="weekday">요일</option>
              </select>
              {newEventWeekOfMonth != null ? (
                <>
                  <select
                    value={newEventWeekOfMonth}
                    onChange={(e) => setNewEventWeekOfMonth(Number(e.target.value))}
                    className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
                  >
                    {WEEK_OF_MONTH_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newEventDayOfWeek}
                    onChange={(e) => setNewEventDayOfWeek(Number(e.target.value))}
                    className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
                  >
                    {RECURRING_WEEKDAY_OPTIONS_WITH_SAT.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}요일
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <span className="flex items-center gap-1 text-sm text-ink/60">
                  매
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={newEventDay}
                    onChange={(e) => setNewEventDay(Number(e.target.value))}
                    className="w-14 rounded-lg border border-line px-2 py-2 text-sm text-center outline-none focus:border-coral"
                  />
                  일
                </span>
              )}
            </>
          )}
          <span className="flex items-center gap-1 text-sm text-ink/60">
            <select
              value={newEventStartHour}
              onChange={(e) => setNewEventStartHour(Number(e.target.value))}
              className="rounded-lg border border-line px-2 py-2 text-sm outline-none focus:border-coral"
            >
              {HOUR_OPTIONS.slice(0, 24).map((h) => (
                <option key={h} value={h}>
                  {h}시
                </option>
              ))}
            </select>
            ~
            <select
              value={newEventEndHour}
              onChange={(e) => setNewEventEndHour(Number(e.target.value))}
              className="rounded-lg border border-line px-2 py-2 text-sm outline-none focus:border-coral"
            >
              {HOUR_OPTIONS.slice(1).map((h) => (
                <option key={h} value={h}>
                  {h}시
                </option>
              ))}
            </select>
          </span>
          <label
            className="flex items-center gap-1 text-sm text-ink/60"
            title="체크하면 스케줄표 시간 칸을 막는 대신, 그 날짜의 요일별 메모장에 이름만 한 줄 표시돼요."
          >
            <input
              type="checkbox"
              checked={newEventAsMemo}
              onChange={(e) => setNewEventAsMemo(e.target.checked)}
            />
            메모
          </label>
          <button
            onClick={addRecurringEvent}
            className="shrink-0 whitespace-nowrap rounded-full bg-ink text-white px-4 py-2 text-sm hover:bg-coral transition"
          >
            추가
          </button>
        </div>
      </section>

      <div id="sms-templates">
        <SmsTemplatesSection initialTemplates={initialSmsTemplates} />
      </div>

      <div id="sms-test">
        <SmsTest />
      </div>

      <div id="sync-diagnostics">
        <SyncDiagnostics
          buildId={buildId}
          initialDevices={initialDevices}
          currentDeviceId={currentDeviceId}
        />
      </div>

      {/* 자유 메모장은 핵심 운영 설정(코치·당직·공휴일·정기일정)보다 우선순위가
          낮아 맨 끝에 둔다 — 설정 페이지에 들어오는 대부분의 이유는 운영
          기본값을 바꾸는 쪽이지 메모를 적으러 오는 쪽이 아니다. */}
      <div id="memo-pad">
        <MemoPad
          title="메모장"
          initialMemos={initialSettingsMemos}
          addUrl="/api/admin/settings-memos"
          itemUrlBase="/api/admin/settings-memos"
        />
      </div>
    </div>
  );
}
