"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BUSINESS_END_HOUR,
  BUSINESS_START_HOUR,
  COACH_COLOR_PALETTE,
  LEAVE_TYPE_LABELS,
  SCHEDULE_HOUR_ROWS,
  SCHEDULE_SATURDAY_HOURS,
  SHORTENED_LEAVE_DIRECTION_LABELS,
} from "@/lib/constants";
import { addDaysToKey, koreaTodayKey, mondayOfWeek } from "@/lib/date";
import type { CoachRow, PtType, SessionEntryType, SessionStatus } from "@/lib/db";
import type { CoachLeaveEntry, CoachScheduleStats, CoachWorkingHours, MemberWithProgress } from "@/lib/schedule";
import type { DayHours } from "@/lib/constants";
import { parseDailyMemoItems, serializeDailyMemoItems, type DailyMemoItem } from "@/lib/daily-memo-checklist";

/** 휴가 표시 문구. 단축근무는 "단축근무(출근 지연 2h)"처럼 방향·시간을 덧붙인다. */
function formatLeaveBadge(l: CoachLeaveEntry): string {
  const base = LEAVE_TYPE_LABELS[l.leaveType] ?? l.leaveType;
  if (l.leaveType === "shortened" && l.direction && l.hours) {
    const dir = SHORTENED_LEAVE_DIRECTION_LABELS[l.direction] ?? l.direction;
    return `${base}(${dir} ${l.hours}h)`;
  }
  return base;
}

type SessionWithMember = {
  id: number;
  member_id: number | null;
  coach_id: number;
  session_date: string;
  session_hour: number;
  session_minute: number;
  status: SessionStatus;
  memo: string;
  entry_type: SessionEntryType;
  pt_type: PtType;
  member_name: string | null;
  coach_name: string;
  ordinal: number | null;
  total_sessions: number | null;
};

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

/** "YYYY-MM-DD" 문자열의 요일 한 글자(월~일)를 반환한다. */
function weekdayLabelForDateKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_LABELS[(dt.getUTCDay() + 6) % 7];
}

/** "17:00" 또는(분이 있으면) "17:20"처럼, 세션의 시:분을 표시용으로 포맷한다. */
function formatHourMinute(hour: number, minute: number): string {
  return `${hour}:${String(minute).padStart(2, "0")}`;
}

/** 주간 스케줄표에서 날짜 칸 바로 아래에 두는 메모 네모박스 — 체크리스트
    형태로 쓴다. 항목을 누르면 바로 체크/해제되고, 입력칸에 적고 Enter를
    누르거나 포커스를 벗어나면 새 항목으로 추가된다. 체크박스 표시가 없는
    옛 메모 줄(이 기능이 생기기 전에 적어둔 것·정기 일정이 자동으로 추가한
    것)도 그냥 미완료 항목으로 보여준다. */
function DailyMemoBox({
  date,
  value,
  onCommit,
}: {
  date: string;
  value: string;
  onCommit: (date: string, content: string) => void;
}) {
  const items = parseDailyMemoItems(value);
  const [draft, setDraft] = useState("");
  // 항목 텍스트를 누르면 그 자리에서 바로 고칠 수 있게 — 지금 고치고 있는
  // 항목의 인덱스와, 입력 중인 내용을 따로 들고 있는다.
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");

  function commitItems(next: DailyMemoItem[]) {
    onCommit(date, serializeDailyMemoItems(next));
  }

  function toggleItem(index: number) {
    commitItems(items.map((it, i) => (i === index ? { ...it, done: !it.done } : it)));
  }

  function removeItem(index: number) {
    commitItems(items.filter((_, i) => i !== index));
  }

  function addItem() {
    const text = draft.trim();
    if (!text) return;
    commitItems([...items, { text, done: false }]);
    setDraft("");
  }

  function startEditing(index: number) {
    setEditingIndex(index);
    setEditDraft(items[index].text);
  }

  // 비워서 저장하면 그 항목을 지운 것으로 취급한다.
  function commitEdit(index: number) {
    setEditingIndex(null);
    const text = editDraft.trim();
    if (!text) {
      removeItem(index);
      return;
    }
    if (text === items[index].text) return;
    commitItems(items.map((it, i) => (i === index ? { ...it, text } : it)));
  }

  return (
    <div className="space-y-0.5">
      {items.map((item, i) => (
        <div
          key={i}
          className="group flex items-start gap-1 rounded px-0.5 py-0.5 text-[10px] leading-tight hover:bg-bone/60"
        >
          <input
            type="checkbox"
            checked={item.done}
            onChange={() => toggleItem(i)}
            className="mt-[1.5px] h-2.5 w-2.5 shrink-0 accent-coral"
          />
          {editingIndex === i ? (
            <input
              autoFocus
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitEdit(i);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingIndex(null);
                }
              }}
              onBlur={() => commitEdit(i)}
              className="min-w-0 flex-1 rounded border border-coral px-1 py-0 text-[10px] leading-tight outline-none"
            />
          ) : (
            <span
              onClick={() => startEditing(i)}
              className={[
                "min-w-0 flex-1 cursor-text break-words",
                item.done ? "text-ink/30 line-through" : "text-ink/80",
              ].join(" ")}
            >
              {item.text}
            </span>
          )}
          <button
            type="button"
            onClick={() => removeItem(i)}
            aria-label="메모 삭제"
            className="shrink-0 text-ink/20 opacity-0 transition hover:text-coral group-hover:opacity-100"
          >
            ×
          </button>
        </div>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addItem();
          }
        }}
        onBlur={addItem}
        placeholder="+ 메모 추가"
        className="w-full rounded-md border border-line/50 bg-white px-1.5 py-1 text-[10px] leading-tight outline-none focus:border-coral placeholder:text-ink/25"
      />
    </div>
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

interface CalendarCell {
  key: string;
  dateKey: string;
  day: number;
  inMonth: boolean;
}

/** "YYYY-MM" 월의 달력을 월요일 시작 7일씩 주 단위로 나눠 반환한다(날짜
    선택 팝오버와 월간 보기 양쪽에서 공용으로 쓴다). 이전/다음 달 빈 칸도
    실제 날짜(dateKey)를 채워 넣어, 눌렀을 때 그 날짜로 바로 이동할 수 있게
    한다(inMonth만 false로 구분). */
function buildCalendarWeeks(monthKey: string): CalendarCell[][] {
  const [year, month] = monthKey.split("-").map(Number);
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const leadDays = (firstOfMonth.getUTCDay() + 6) % 7; // 0=월 ~ 6=일
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const cells: CalendarCell[] = [];
  for (let i = leadDays; i > 0; i--) {
    const dt = new Date(Date.UTC(year, month - 1, 1 - i));
    cells.push({
      key: `lead-${i}`,
      dateKey: `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`,
      day: dt.getUTCDate(),
      inMonth: false,
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ key: `d-${d}`, dateKey: `${year}-${pad2(month)}-${pad2(d)}`, day: d, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const idx = cells.length - (leadDays + daysInMonth);
    const dt = new Date(Date.UTC(year, month, idx + 1));
    cells.push({
      key: `trail-${idx}`,
      dateKey: `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`,
      day: dt.getUTCDate(),
      inMonth: false,
    });
  }

  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "YYYY-MM"에 개월 수를 더한다(음수 가능). */
function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return `${nextYear}-${pad2(nextMonth)}`;
}

/** 월간 보기용 세션·휴무 데이터를 서버에서 받아온다. */
async function fetchMonthData(
  monthCursor: string
): Promise<{ sessions: SessionWithMember[]; leaves: Record<string, CoachLeaveEntry[]> }> {
  const [y, m] = monthCursor.split("-").map(Number);
  const from = `${monthCursor}-01`;
  const to = `${monthCursor}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  const [sessionsRes, dutyRes] = await Promise.all([
    fetch(`/api/admin/sessions?from=${from}&to=${to}`),
    fetch(`/api/admin/duty-calendar?month=${monthCursor}`),
  ]);
  const sessionsData = sessionsRes.ok ? await sessionsRes.json() : null;
  const dutyData = dutyRes.ok ? await dutyRes.json() : null;
  return {
    sessions: sessionsData?.sessions ?? [],
    leaves: dutyData?.leaves ?? {},
  };
}

const CATEGORY_LABELS: Record<SessionEntryType, string> = {
  session: "PT 수업",
  consultation: "상담",
  trial: "체험",
  memo: "개인 일정",
  blocked: "수업 불가",
};

const STATUS_STYLE: Record<SessionStatus, string> = {
  reserved: "bg-sky-100 border-sky-400 text-sky-900",
  no_show: "bg-red-100 border-red-400 text-red-800 line-through",
  cancelled: "bg-transparent border-dashed border-line text-ink/30 line-through",
  done: "bg-sky-100 border-sky-400 text-sky-900 line-through",
};

const MEMO_STYLE = "bg-violet-200 border-violet-500 text-violet-900";
const MEMO_DONE_STYLE = "bg-violet-100 border-violet-400 text-violet-700 line-through";
const CONSULT_STYLE = "bg-amber-200 border-amber-500 text-amber-900";
const TRIAL_STYLE = "bg-emerald-200 border-emerald-500 text-emerald-900";
const BLOCKED_STYLE = "bg-slate-300 border-slate-600 text-slate-900";

const STATUS_LABEL: Record<SessionStatus, string> = {
  reserved: "예약",
  no_show: "노쇼",
  cancelled: "취소",
  done: "완료",
};

/** 일정 pill의 배경/테두리 스타일. 상담·메모·수업불가는 상태와 무관하게 고정 톤을 쓴다(취소·완료 제외).
    개인 일정(memo)을 완료 처리하면 제목에 취소선을 그어 한눈에 끝난 일정임을 알 수 있게 한다. */
function entryStyle(session: SessionWithMember): string {
  if (session.entry_type === "memo") return session.status === "done" ? MEMO_DONE_STYLE : MEMO_STYLE;
  if (session.entry_type === "blocked") return BLOCKED_STYLE;
  if (session.status === "cancelled") return STATUS_STYLE.cancelled;
  if (session.entry_type === "consultation") return CONSULT_STYLE;
  if (session.entry_type === "trial") return TRIAL_STYLE;
  return STATUS_STYLE[session.status];
}

function entryIcon(session: SessionWithMember): string {
  switch (session.entry_type) {
    case "consultation":
      return "💬 ";
    case "trial":
      return "🎫 ";
    case "memo":
      return "📝 ";
    case "blocked":
      return "🚫 ";
    case "session":
      return session.pt_type === "2:1" ? "👥 " : "";
    default:
      return "";
  }
}

function isSimpleEntry(session: SessionWithMember): boolean {
  return session.entry_type === "memo" || session.entry_type === "blocked";
}

function entryMainLabel(session: SessionWithMember): string {
  if (isSimpleEntry(session)) return session.memo || (session.entry_type === "blocked" ? "수업 불가" : "메모");
  return session.member_name ?? "";
}

/** 정시가 아닌 분(예: 15시 20분)에 시작하는 일정은 스케줄표 칸에 "(20)"처럼
    이름 앞에 분을 표시한다. 정시(0분)면 표시하지 않는다. */
function minutePrefix(session: SessionWithMember): string {
  return session.session_minute ? `(${session.session_minute})` : "";
}

/** 세션 pill에 표시할 "진행/총" 회차 문구. 실제 PT 수업(1:1/2:1)에만 표시하고,
    상담·개인 일정·수업 불가는 패키지 회차를 소진하는 게 아니므로 표시하지 않는다. */
function progressLabel(session: SessionWithMember): string | null {
  if (session.entry_type !== "session") return null;
  const total = Number(session.total_sessions);
  if (!total) return null;
  return `${session.ordinal ?? "-"}/${total}`;
}

/** 재등록 골든벨은 활성 회원의 세션에서만, 그 pill 자체의 회차 기준으로
    "총 회차 - 이 회차 ≤ 3"이면 뜬다. 잔여는 예약분까지 포함한 회차(ordinal)로
    판단한다 — 완료(출석)만 세면 예약은 해뒀지만 아직 안 지난 미래 회차들이
    잔여에 잡혀 정작 마지막 몇 회차 pill에서 종이 안 뜨는 문제가 있었다. */
function isGoldenBellSession(session: SessionWithMember, goldenBellMemberIds: Set<number>): boolean {
  if (session.entry_type !== "session" || session.member_id === null) return false;
  if (!goldenBellMemberIds.has(session.member_id)) return false;
  const total = Number(session.total_sessions);
  if (!total || session.ordinal === null) return false;
  return total - session.ordinal <= 3;
}

function SessionCellButton({
  session,
  hour,
  goldenBellMemberIds,
  onEdit,
  onCreate,
  onEmptyContextMenu,
  mergedSessions,
  onEditMerged,
  onContextMenu,
}: {
  session: SessionWithMember | undefined;
  /** 빈 칸 버튼에 "+9시 추가"처럼 시간을 표시하기 위함 — 요일별로 열이 나란히
      있는 "이번 주 전체" 보기에서는 맨 왼쪽 칸에만 시간이 적혀 있어, 이 표시가
      없으면 오른쪽 요일 열에서는 지금 몇 시 줄인지 알기 어렵다. */
  hour: number;
  goldenBellMemberIds: Set<number>;
  onEdit: (session: SessionWithMember) => void;
  onCreate: () => void;
  /** 빈 칸을 우클릭했을 때 — 복사해둔 일정이 있으면 "여기에 붙여넣기" 메뉴를 띄운다. */
  onEmptyContextMenu?: (e: React.MouseEvent) => void;
  /** 연속된 시간대를 하나로 합친 칸일 때, 그 안에 포함된 전체 항목(2개 이상). */
  mergedSessions?: SessionWithMember[];
  onEditMerged?: (sessions: SessionWithMember[]) => void;
  onContextMenu?: (e: React.MouseEvent, sessions: SessionWithMember[]) => void;
}) {
  if (!session) {
    return (
      <button
        onClick={onCreate}
        onContextMenu={onEmptyContextMenu}
        className="w-full rounded-lg border border-dashed border-line px-2 py-1.5 text-left text-xs text-ink/30 hover:text-coral hover:border-coral transition truncate"
      >
        + {hour}시 추가
      </button>
    );
  }
  const isMerged = !!mergedSessions && mergedSessions.length > 1;
  return (
    <button
      draggable
      onDragStart={(e) => {
        const ids = isMerged ? mergedSessions!.map((s) => s.id) : [session.id];
        e.dataTransfer.setData("text/plain", JSON.stringify({ ids }));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => (isMerged ? onEditMerged?.(mergedSessions!) : onEdit(session))}
      onContextMenu={(e) => onContextMenu?.(e, isMerged ? mergedSessions! : [session])}
      style={{ WebkitTouchCallout: "none" }}
      className={[
        "w-full h-full rounded-lg border px-2 py-1.5 text-left text-xs transition hover:shadow-sm cursor-grab active:cursor-grabbing",
        entryStyle(session),
      ].join(" ")}
    >
      {isSimpleEntry(session) ? (
        <span className="font-medium block break-words leading-tight">
          {entryIcon(session)}
          {minutePrefix(session)}
          {entryMainLabel(session)}
        </span>
      ) : (
        <>
          <span className="font-medium block break-words leading-tight">
            {entryIcon(session)}
            {minutePrefix(session)}
            {session.member_name}
            {progressLabel(session) && (
              <span className="ml-1 font-normal opacity-70">{progressLabel(session)}</span>
            )}
            {isGoldenBellSession(session, goldenBellMemberIds) && (
              <span className="ml-1" title="재등록 골든타임 — 잔여 3회 이하">
                🔔
              </span>
            )}
          </span>
          {session.status !== "reserved" && (
            <span className="block text-[10px] opacity-70">{STATUS_LABEL[session.status]}</span>
          )}
          {session.memo && (
            <span className="block text-[10px] opacity-60 break-words leading-tight">
              {session.memo}
            </span>
          )}
        </>
      )}
    </button>
  );
}

function formatWeekLabel(dateKeys: string[]) {
  const [, m1, d1] = dateKeys[0].split("-");
  const [, m2, d2] = dateKeys[dateKeys.length - 1].split("-");
  return `${Number(m1)}.${Number(d1)} - ${Number(m2)}.${Number(d2)}`;
}

export function ScheduleGrid({
  weekStart,
  dateKeys,
  today,
  coaches,
  members,
  initialSessions,
  dayHours,
  holidayMap,
  coachStats: initialCoachStats,
  initialDailyMemos,
  dutyOverrides,
  coachWorkingHours,
  coachLeaves,
  initialCoachFilter,
  basePath = "/admin/schedule",
}: {
  weekStart: string;
  dateKeys: string[];
  today: string;
  coaches: CoachRow[];
  members: MemberWithProgress[];
  initialSessions: SessionWithMember[];
  dayHours: Record<string, DayHours>;
  holidayMap: Record<string, string>;
  coachStats: Record<number, CoachScheduleStats>;
  /** 날짜(YYYY-MM-DD)별 스케줄표 메모 한 줄 — 그 날짜 칸 바로 아래 네모박스에 쓴다. */
  initialDailyMemos: Record<string, string>;
  /** 날짜(YYYY-MM-DD, 토요일만) -> 당직 코치. coachId가 null이면 그 토요일은
      당직자 없음(휴무)을 명시적으로 나타낸다. */
  dutyOverrides: Record<string, { coachId: number | null; coachName: string | null }>;
  /** 코치별 근무시간(평일/토요일). 값이 없는 코치는 제한 없음으로 취급한다. */
  coachWorkingHours: Record<number, CoachWorkingHours>;
  /** 날짜별 코치 휴가 기록. 단축근무 외 유형은 그날 종일 근무 외 시간으로
      표시하고, 단축근무는 출근/퇴근 시간을 보정한다(예약 자체는 막지 않음). */
  coachLeaves: Record<string, CoachLeaveEntry[]>;
  /** 특정 코치 하나만 골라둔 채로 열고 싶을 때(예: PT 일지 화면에 그 회원
      담당 코치의 스케줄만 끼워 넣을 때) 초기 coachFilter 값을 지정한다.
      생략하면 평소대로 "코치 전체"로 연다. */
  initialCoachFilter?: number;
  /** 주 이동("이전/다음 주", "오늘", 날짜 선택, 날짜 칸 클릭)이 이동할 경로.
      생략하면 실제 스케줄 화면(/admin/schedule)으로 이동한다. PT 일지 화면처럼
      다른 페이지 안에 이 그리드를 끼워 넣을 때는, 그 페이지 자신의 경로를
      넘겨서 주를 넘겨도 그 페이지 안에 그대로 머물게 한다. */
  basePath?: string;
}) {
  const router = useRouter();
  const [sessions, setSessions] = useState(initialSessions);
  // 노쇼 처리/기록 삭제 같은 빠른 동작(quickPatch/quickDelete) 뒤에도 KPI
  // 카드(이번 달 노쇼 등)가 서버 최초 렌더 시점 값에 멈춰 있지 않도록,
  // refreshSessions에서 세션 목록과 함께 다시 불러온다.
  const [coachStats, setCoachStats] = useState(initialCoachStats);
  const [loading, setLoading] = useState(false);
  const [createTarget, setCreateTarget] = useState<{
    date: string;
    hour: number;
    coachId: number;
  } | null>(null);
  const [editTarget, setEditTarget] = useState<SessionWithMember | null>(null);
  const [mergedEditTarget, setMergedEditTarget] = useState<SessionWithMember[] | null>(null);
  const [contextMenu, setContextMenu] = useState<
    | { kind: "entry"; x: number; y: number; sessions: SessionWithMember[] }
    | { kind: "empty"; x: number; y: number; date: string; hour: number; coachId: number }
    | null
  >(null);
  /** "복사"로 담아둔 일정(들). 다른 빈 칸에 우클릭하면 여기 담긴 내용을
      그대로 붙여넣을 수 있다. */
  const [clipboard, setClipboard] = useState<SessionWithMember[] | null>(null);
  const [dutyOverridesState, setDutyOverridesState] = useState(dutyOverrides);
  const [dutyEditDate, setDutyEditDate] = useState<{ date: string; weekday: number } | null>(null);
  const [coachFilter, setCoachFilter] = useState<number | "all">(initialCoachFilter ?? "all");
  const [dailyMemos, setDailyMemos] = useState(initialDailyMemos);
  const allGridScrollRef = useRef<HTMLDivElement | null>(null);

  /** 날짜 칸 아래 메모 네모박스에서 포커스를 벗어났을 때 호출 — 화면은 바로
      바꾸고(낙관적 업데이트), 서버 저장은 비동기로 진행한다. */
  const saveDailyMemo = useCallback((date: string, content: string) => {
    setDailyMemos((prev) => ({ ...prev, [date]: content }));
    fetch("/api/admin/daily-schedule-memos", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, content }),
    }).catch(() => {});
  }, []);

  // 주간/월간 보기 전환. 월간 보기는 이 상태가 바뀔 때만 해당 월의 일정을
  // 별도로 불러온다(기본 주간 보기는 기존처럼 서버에서 그 주 데이터만 받아와
  // 빠르게 뜨고, 월간 보기를 쓸 때만 추가 요청이 나가게 하기 위함).
  const [viewMode, setViewMode] = useState<"week" | "month">("week");
  const [monthCursor, setMonthCursor] = useState(weekStart.slice(0, 7)); // "YYYY-MM"
  const [monthSessions, setMonthSessions] = useState<SessionWithMember[] | null>(null);
  const [monthLeaves, setMonthLeaves] = useState<Record<string, CoachLeaveEntry[]>>({});
  const [monthLoading, setMonthLoading] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerCursor, setPickerCursor] = useState(weekStart.slice(0, 7)); // "YYYY-MM"

  const loadMonthData = useCallback(async () => {
    setMonthLoading(true);
    try {
      const { sessions, leaves } = await fetchMonthData(monthCursor);
      setMonthSessions(sessions);
      setMonthLeaves(leaves);
    } finally {
      setMonthLoading(false);
    }
  }, [monthCursor]);

  useEffect(() => {
    if (viewMode !== "month") return;
    let cancelled = false;
    async function run() {
      setMonthLoading(true);
      try {
        const { sessions, leaves } = await fetchMonthData(monthCursor);
        if (!cancelled) {
          setMonthSessions(sessions);
          setMonthLeaves(leaves);
        }
      } finally {
        if (!cancelled) setMonthLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [viewMode, monthCursor]);

  const effectiveCoaches = coaches.length > 0 ? coaches : [];

  /** 그 토요일·공휴일의 당직자를 계산한다. 배정이 없으면 null, coachId: null이면
      "이 날은 당직자 없음"을 뜻한다. */
  function resolveDuty(date: string): { coachId: number | null; coachName: string | null } | null {
    return dutyOverridesState[date] ?? null;
  }

  /** 코치의 근무시간 설정 밖인지를 판단한다. 토요일은 코치별 설정이 아니라
      당직 배정을 따른다 — 그 토요일 당직 코치만 9~15시 근무, 나머지 코치는
      하루 종일 근무 외 시간으로 취급한다. 공휴일(토요일 제외)은 모든 코치가
      토요일과 같은 단축 시간(9~15시)으로 근무한다. 평일은 요일별(월~금,
      0~4)로 다른 시간대를 쓸 수 있고, 설정이 없는 코치는 항상 false(제한 없음). */
  function leavesFor(coachId: number, date: string): CoachLeaveEntry[] {
    return (coachLeaves[date] ?? []).filter((l) => l.coachId === coachId);
  }

  function isOutsideWorkingHours(coachId: number, date: string, hour: number): boolean {
    const weekdayIndex = dateKeys.indexOf(date);
    const leavesToday = leavesFor(coachId, date);
    // 단축근무 외 휴가(휴무/연속 휴가/병가/생일휴가)는 그날 종일 근무 외 시간으로
    // 취급한다 — 예약 자체를 막지는 않고 회색 표시만 한다.
    if (leavesToday.some((l) => l.leaveType !== "shortened")) return true;

    let start: number | undefined;
    let end: number | undefined;
    if (weekdayIndex === 5) {
      const duty = resolveDuty(date);
      if (!duty || duty.coachId !== coachId) return true;
      start = SCHEDULE_SATURDAY_HOURS.start;
      end = SCHEDULE_SATURDAY_HOURS.end;
    } else if (holidayMap[date]) {
      start = SCHEDULE_SATURDAY_HOURS.start;
      end = SCHEDULE_SATURDAY_HOURS.end;
    } else {
      const wh = coachWorkingHours[coachId];
      if (wh) {
        start = wh.weekdayStarts[weekdayIndex];
        end = wh.weekdayEnds[weekdayIndex];
      }
    }

    // 단축근무는 출근을 늦추거나(late_start) 퇴근을 당긴다(early_leave). 코치
    // 근무시간 제한이 따로 없어도(start/end 미설정) 스튜디오 영업시간을 기준으로
    // 보정한다.
    const shortened = leavesToday.find((l) => l.leaveType === "shortened");
    if (shortened?.direction && shortened.hours) {
      let baseStart = start ?? BUSINESS_START_HOUR;
      let baseEnd = end ?? BUSINESS_END_HOUR;
      if (shortened.direction === "late_start") baseStart += shortened.hours;
      else baseEnd -= shortened.hours;
      start = baseStart;
      end = baseEnd;
    }

    if (start === undefined || end === undefined) return false;
    return hour < start || hour >= end;
  }

  const visibleCoaches =
    coachFilter === "all" ? effectiveCoaches : effectiveCoaches.filter((c) => c.id === coachFilter);
  /** 코치를 한 명만 선택하면 요일 탭 대신 그 코치의 이번 주 전체를 한 화면에 보여준다. */
  const singleCoach =
    coachFilter !== "all" ? (effectiveCoaches.find((c) => c.id === coachFilter) ?? null) : null;

  /** 코치별 색상은 전체 코치 목록 기준 순서로 고정해, 필터링해도 같은 코치는 항상 같은 색을 쓴다. */
  const coachColorMap = useMemo(() => {
    const map = new Map<number, (typeof COACH_COLOR_PALETTE)[number]>();
    coaches.forEach((c, i) => {
      map.set(c.id, COACH_COLOR_PALETTE[i % COACH_COLOR_PALETTE.length]);
    });
    return map;
  }, [coaches]);

  /** 날짜(YYYY-MM-DD) -> 그날이 생일인 재직 코치 이름들. 연도는 무시하고 월·일만 비교한다. */
  function birthdayCoachNamesFor(dateKey: string): string[] {
    const monthDay = dateKey.slice(5);
    return effectiveCoaches.filter((c) => c.birthday && c.birthday.slice(5) === monthDay).map((c) => c.name);
  }

  /** 재등록 골든벨 대상 회원 — 활성 회원이면 후보이고, 실제로 종이 뜰지는
      각 pill의 회차(ordinal)가 판단한다(isGoldenBellSession). members는 이미
      활성 회원만 넘어오므로 여기서는 그대로 id만 모은다. */
  const goldenBellMemberIds = useMemo(() => new Set(members.map((m) => m.id)), [members]);

  const sessionMap = useMemo(() => {
    const map = new Map<string, SessionWithMember>();
    for (const s of sessions) {
      map.set(`${s.session_date}-${s.coach_id}-${s.session_hour}`, s);
    }
    return map;
  }, [sessions]);

  /** 개인 일정·수업 불가처럼 여러 시간을 한 번에 등록한 항목은 시간마다 별도
      행으로 저장되지만, 내용이 같은 채로 연속된 시간대라면 스케줄표에서 하나의
      칸으로 이어 붙여 보여준다(값은 followerCells에서 null 처리, leader만 표시). */
  const spanInfoMap = useMemo(() => {
    const map = new Map<string, { span: number; isFollower: boolean; sessions: SessionWithMember[] }>();
    for (const d of dateKeys) {
      const dh = dayHours[d];
      if (!dh || dh.closed) continue;
      for (const coach of coaches) {
        let hour = dh.start;
        while (hour < dh.end) {
          const key = `${d}-${coach.id}-${hour}`;
          const session = sessionMap.get(key);
          if (!session || !isSimpleEntry(session)) {
            hour += 1;
            continue;
          }
          let runEnd = hour + 1;
          const runSessions = [session];
          while (runEnd < dh.end) {
            const next = sessionMap.get(`${d}-${coach.id}-${runEnd}`);
            if (
              next &&
              next.entry_type === session.entry_type &&
              next.status === session.status &&
              (next.memo || "") === (session.memo || "")
            ) {
              runSessions.push(next);
              runEnd += 1;
            } else {
              break;
            }
          }
          const span = runEnd - hour;
          for (let h = hour; h < runEnd; h++) {
            map.set(`${d}-${coach.id}-${h}`, { span, isFollower: h !== hour, sessions: runSessions });
          }
          hour = runEnd;
        }
      }
    }
    return map;
  }, [dateKeys, dayHours, coaches, sessionMap]);

  /** "코치 전체"를 볼 때 KPI 카드에 쓰는, 전체 코치 합산 통계(이번 달/이번 주). */
  const totalStats = useMemo(() => {
    return Object.values(coachStats).reduce(
      (acc, s) => ({
        monthPt: acc.monthPt + s.monthPt,
        monthPair: acc.monthPair + s.monthPair,
        weekPt: acc.weekPt + s.weekPt,
        weekPair: acc.weekPair + s.weekPair,
        monthConsultation: acc.monthConsultation + s.monthConsultation,
        monthNoShowSession: acc.monthNoShowSession + s.monthNoShowSession,
        monthNoShowConsultation: acc.monthNoShowConsultation + s.monthNoShowConsultation,
      }),
      {
        monthPt: 0,
        monthPair: 0,
        weekPt: 0,
        weekPair: 0,
        monthConsultation: 0,
        monthNoShowSession: 0,
        monthNoShowConsultation: 0,
      },
    );
  }, [coachStats]);

  /** "코치 전체" 주간 그리드를 열면 항상 월요일부터 보이는데, 오늘 요일이 화면
      밖에 있을 수 있어 처음부터 오늘 요일이 보이도록 가로 스크롤을 맞춰준다. */
  useEffect(() => {
    if (coachFilter !== "all") return;
    const container = allGridScrollRef.current;
    if (!container) return;
    const todayCell = container.querySelector<HTMLElement>(`[data-date="${today}"]`);
    if (!todayCell) return;
    const offset =
      todayCell.getBoundingClientRect().left -
      container.getBoundingClientRect().left +
      container.scrollLeft;
    container.scrollLeft = Math.max(0, offset - 64);
  }, [coachFilter, dateKeys, today]);

  async function refreshSessions() {
    const weekEnd = dateKeys[dateKeys.length - 1];
    const monthKey = weekStart.slice(0, 7);
    const [sessionsRes, statsRes] = await Promise.all([
      fetch(`/api/admin/sessions?from=${weekStart}&to=${weekEnd}`),
      fetch(
        `/api/admin/schedule/stats?monthKey=${monthKey}&weekStart=${weekStart}&weekEnd=${weekEnd}`,
      ),
    ]);
    if (sessionsRes.ok) {
      const data = await sessionsRes.json();
      setSessions(data.sessions ?? []);
    }
    if (statsRes.ok) {
      const data = await statsRes.json();
      setCoachStats(data.stats ?? {});
    }
  }

  // 홈 화면에 추가한 모바일 PWA는 아이콘을 다시 눌러 돌아와도 iOS/일부
  // 브라우저가 새로고침 없이 떠나기 전 화면을 그대로 보여준다. 그 사이
  // 다른 기기(PC 등)에서 일정·메모를 바꿨다면 화면이 낡은 상태로 남아있게
  // 되므로, 탭/화면이 다시 보이게 될 때마다 최신 데이터를 다시 받아온다.
  useEffect(() => {
    function refreshOnVisible() {
      if (document.visibilityState !== "visible") return;
      refreshSessions();
      if (viewMode === "month") loadMonthData();
    }
    document.addEventListener("visibilitychange", refreshOnVisible);
    window.addEventListener("pageshow", refreshOnVisible);
    window.addEventListener("focus", refreshOnVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshOnVisible);
      window.removeEventListener("pageshow", refreshOnVisible);
      window.removeEventListener("focus", refreshOnVisible);
    };
    // refreshSessions는 매 렌더마다 새로 만들어지는 함수라 deps에 넣으면
    // 리스너를 불필요하게 매번 다시 등록하게 된다. weekStart/dateKeys가
    // 바뀔 때만 다시 구독하면 되므로 의도적으로 생략한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart, dateKeys, viewMode, loadMonthData]);

  /** 일정 칸을 오른쪽 클릭(또는 길게 눌러)하면 종류별 자주 쓰는 동작만 모은
      빠른 메뉴를 띄운다. PT 수업·상담·체험은 복사/노쇼/취소/삭제, 개인 일정은
      복사/완료 처리/삭제, 수업 불가는 복사/삭제만 지원한다. */
  function openQuickMenu(e: React.MouseEvent, sessionsForMenu: SessionWithMember[]) {
    const first = sessionsForMenu[0];
    if (
      first.entry_type !== "session" &&
      first.entry_type !== "consultation" &&
      first.entry_type !== "trial" &&
      first.entry_type !== "memo" &&
      first.entry_type !== "blocked"
    ) {
      return;
    }
    e.preventDefault();
    setContextMenu({ kind: "entry", x: e.clientX, y: e.clientY, sessions: sessionsForMenu });
  }

  /** 빈 칸을 우클릭했을 때: 복사해둔 일정이 있을 때만 "여기에 붙여넣기" 메뉴를
      띄운다. 복사한 게 없으면 평소처럼 브라우저 기본 메뉴를 그대로 둔다. */
  function openPasteMenu(e: React.MouseEvent, date: string, hour: number, coachId: number) {
    if (!clipboard) return;
    e.preventDefault();
    setContextMenu({ kind: "empty", x: e.clientX, y: e.clientY, date, hour, coachId });
  }

  function copyToClipboard(sessionsForMenu: SessionWithMember[]) {
    setContextMenu(null);
    setClipboard(sessionsForMenu);
  }

  /** 복사해둔 일정(들)을 대상 칸에 붙여넣는다. 여러 시간이 합쳐진 칸(개인
      일정·수업 불가)이면 리더와의 시간차를 유지한 채 한꺼번에 붙여넣는다.
      상태는 항상 "예약"으로 새로 시작한다(취소·노쇼 상태까지 복사하지 않음). */
  async function pasteClipboard(targetDate: string, targetHour: number, targetCoachId: number) {
    setContextMenu(null);
    if (!clipboard) return;

    const leaderHour = Math.min(...clipboard.map((s) => s.session_hour));
    const targets = clipboard.map((s) => ({
      hour: targetHour + (s.session_hour - leaderHour),
      source: s,
    }));

    const dh = dayHours[targetDate];
    if (targets.some((t) => !dh || dh.closed || t.hour < dh.start || t.hour >= dh.end)) {
      alert("영업 시간을 벗어난 시간이에요.");
      return;
    }
    for (const t of targets) {
      if (sessionMap.get(`${targetDate}-${targetCoachId}-${t.hour}`)) {
        alert("이미 일정이 있는 시간이에요.");
        return;
      }
    }

    setLoading(true);
    const results = await Promise.all(
      targets.map((t) =>
        fetch("/api/admin/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            memberId: t.source.member_id,
            coachId: targetCoachId,
            date: targetDate,
            hour: t.hour,
            memo: t.source.memo,
            entryType: t.source.entry_type,
            ptType: t.source.pt_type,
          }),
        }),
      ),
    );
    const failed = results.find((r) => !r.ok);
    if (failed) {
      const data = await failed.json().catch(() => ({}));
      alert(data.error ?? "붙여넣기 중 오류가 발생했습니다.");
    }
    await refreshSessions();
    setLoading(false);
  }

  async function quickPatch(sessionsForMenu: SessionWithMember[], body: Record<string, unknown>) {
    setContextMenu(null);
    await Promise.all(
      sessionsForMenu.map((s) =>
        fetch(`/api/admin/sessions/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      ),
    );
    await refreshSessions();
  }

  async function quickDelete(sessionsForMenu: SessionWithMember[]) {
    setContextMenu(null);
    const confirmMessage =
      sessionsForMenu.length > 1 ? "이 시간대 전체를 완전히 삭제할까요?" : "이 일정을 완전히 삭제할까요?";
    if (!confirm(confirmMessage)) return;
    await Promise.all(sessionsForMenu.map((s) => fetch(`/api/admin/sessions/${s.id}`, { method: "DELETE" })));
    await refreshSessions();
  }

  useEffect(() => {
    if (!contextMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextMenu(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [contextMenu]);

  /** 일정 pill을 드래그해서 다른 시간/코치 칸에 놓으면 그 칸으로 이동시킨다.
      개인 일정·수업 불가처럼 여러 시간이 하나로 합쳐진 칸이면, 안에 포함된
      모든 항목을 리더와의 시간차를 유지한 채 한꺼번에 옮긴다. */
  async function handleDropOnCell(
    e: React.DragEvent,
    targetDate: string,
    targetHour: number,
    targetCoachId: number,
  ) {
    e.preventDefault();
    let ids: number[] = [];
    try {
      const parsed = JSON.parse(e.dataTransfer.getData("text/plain")) as { ids?: unknown };
      if (Array.isArray(parsed.ids)) {
        ids = parsed.ids.filter((n): n is number => Number.isInteger(n));
      }
    } catch {
      ids = [];
    }
    if (ids.length === 0) return;

    const draggedSessions = ids
      .map((id) => sessions.find((s) => s.id === id))
      .filter((s): s is SessionWithMember => !!s);
    if (draggedSessions.length === 0) return;

    const leaderHour = Math.min(...draggedSessions.map((s) => s.session_hour));
    const moves = draggedSessions.map((s) => ({
      id: s.id,
      newHour: targetHour + (s.session_hour - leaderHour),
    }));

    const noChange = draggedSessions.every(
      (s, i) =>
        s.session_date === targetDate &&
        s.coach_id === targetCoachId &&
        s.session_hour === moves[i].newHour,
    );
    if (noChange) return;

    const dh = dayHours[targetDate];
    if (moves.some((m) => !dh || dh.closed || m.newHour < dh.start || m.newHour >= dh.end)) {
      alert("영업 시간을 벗어난 시간이에요.");
      return;
    }

    const draggedIdSet = new Set(ids);
    for (const m of moves) {
      const existing = sessionMap.get(`${targetDate}-${targetCoachId}-${m.newHour}`);
      if (existing && !draggedIdSet.has(existing.id)) {
        alert("이미 일정이 있는 시간이에요.");
        return;
      }
    }

    setLoading(true);
    const results = await Promise.all(
      moves.map((m) =>
        fetch(`/api/admin/sessions/${m.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: targetDate, hour: m.newHour, coachId: targetCoachId }),
        }),
      ),
    );
    const failed = results.find((r) => !r.ok);
    if (failed) {
      const data = await failed.json().catch(() => ({}));
      alert(data.error ?? "이동 중 오류가 발생했습니다.");
    }
    await refreshSessions();
    setLoading(false);
  }

  function goWeek(offsetDays: number) {
    const nextStart = addDaysToKey(weekStart, offsetDays);
    router.push(`${basePath}?week=${nextStart}`);
  }

  function goToday() {
    router.push(basePath);
  }

  /** 토요일 당직을 지정/해제한다. coachId가 undefined면 그 날짜의 당직 지정을
      완전히 지우고, null이면 "이 토요일은 당직자 없음"을 명시적으로 저장한다.
      서버가 거부하면(토요일이 아닌 날짜 등) 낙관적으로 바꿔둔 화면 상태를
      되돌리고 사유를 안내한다. */
  async function assignDutyOverride(date: string, coachId: number | null | undefined) {
    const prevState = dutyOverridesState;
    const coach = typeof coachId === "number" ? effectiveCoaches.find((c) => c.id === coachId) : null;
    setDutyOverridesState((prev) => {
      const next = { ...prev };
      if (coachId === undefined) delete next[date];
      else next[date] = { coachId, coachName: coach?.name ?? null };
      return next;
    });
    setDutyEditDate(null);
    const res = await fetch("/api/admin/duty-override", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        coachId === undefined ? { date, clear: true } : { date, coachId },
      ),
    });
    if (!res.ok) {
      setDutyOverridesState(prevState);
      const data = await res.json().catch(() => ({}));
      alert(data.error ?? "당직 지정에 실패했습니다.");
    }
  }

  return (
    <div>
      {/* KPI 카드 — 코치를 한 명 선택하면 그 코치의, "코치 전체"면 전체 합산 통계를 보여준다.
          "OO월" 카드들은 실제 오늘이 아니라 지금 보고 있는 주(weekStart)가 속한 달 기준이라,
          지난달·다음달 주간을 보고 있으면 그 달의 통계로 자동으로 바뀐다. */}
      <p className="text-xs font-medium tracking-[0.1em] text-ink/40 uppercase mb-2">현황</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {(() => {
          const stats = singleCoach ? coachStats[singleCoach.id] : totalStats;
          const statsMonth = Number(weekStart.split("-")[1]);
          // "코치 전체"로 볼 때만 각 코치가 몇 건씩 했는지 한 줄로 덧붙인다 — 코치를
          // 한 명 선택하면 이미 그 코치만의 숫자라 굳이 또 나눠 보여줄 필요가 없다.
          function perCoachLine(pick: (s: CoachScheduleStats | undefined) => number): string | null {
            if (singleCoach) return null;
            const parts = coaches.map((c) => `${c.name} ${pick(coachStats[c.id])}`);
            return parts.length > 0 ? parts.join(" · ") : null;
          }
          return [
            {
              label: `${statsMonth}월 수업수`,
              value: (stats?.monthPt ?? 0) + (stats?.monthPair ?? 0),
              detail: `1:1 ${stats?.monthPt ?? 0}회 · 2:1 ${stats?.monthPair ?? 0}회`,
              perCoach: perCoachLine((s) => (s?.monthPt ?? 0) + (s?.monthPair ?? 0)),
              color: "text-ink",
            },
            {
              label: "이번 주 수업수",
              value: (stats?.weekPt ?? 0) + (stats?.weekPair ?? 0),
              detail: `1:1 ${stats?.weekPt ?? 0}회 · 2:1 ${stats?.weekPair ?? 0}회`,
              perCoach: perCoachLine((s) => (s?.weekPt ?? 0) + (s?.weekPair ?? 0)),
              color: "text-coral",
            },
            {
              label: `${statsMonth}월 상담수`,
              value: stats?.monthConsultation ?? 0,
              detail: null,
              perCoach: perCoachLine((s) => s?.monthConsultation ?? 0),
              color: "text-sage",
            },
            {
              label: `${statsMonth}월 노쇼`,
              value: (stats?.monthNoShowSession ?? 0) + (stats?.monthNoShowConsultation ?? 0),
              detail: `PT ${stats?.monthNoShowSession ?? 0}회 · 상담 ${stats?.monthNoShowConsultation ?? 0}회`,
              perCoach: perCoachLine((s) => (s?.monthNoShowSession ?? 0) + (s?.monthNoShowConsultation ?? 0)),
              color: "text-red-500",
            },
          ];
        })().map((card) => (
          <div
            key={card.label}
            className="rounded-2xl bg-white border border-line/60 shadow-sm px-5 py-4"
          >
            <p className="text-xs text-ink/50 mb-2">{card.label}</p>
            <p className={`text-lg sm:text-2xl font-semibold ${card.color}`}>{card.value}</p>
            {card.detail && <p className="text-xs text-ink/40 mt-1">{card.detail}</p>}
            {card.perCoach && <p className="text-xs text-ink/40 mt-1">{card.perCoach}</p>}
          </div>
        ))}
      </div>

      {/* 보기 전환 + 날짜 네비게이션 */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="flex items-center gap-1 rounded-full bg-bone/70 p-1">
            <button
              type="button"
              onClick={() => setViewMode("week")}
              className={[
                "rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                viewMode === "week" ? "bg-coral text-white shadow-sm" : "text-ink/60 hover:text-ink",
              ].join(" ")}
            >
              주간
            </button>
            <button
              type="button"
              onClick={() => {
                setMonthCursor(weekStart.slice(0, 7));
                setViewMode("month");
              }}
              className={[
                "rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                viewMode === "month" ? "bg-coral text-white shadow-sm" : "text-ink/60 hover:text-ink",
              ].join(" ")}
            >
              월간
            </button>
          </span>

          {viewMode === "week" ? (
            <>
              <button
                onClick={() => goWeek(-7)}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-sm hover:bg-bone transition"
              >
                ‹ 이전 주
              </button>
              <button
                onClick={goToday}
                className="rounded-full bg-ink text-white px-4 py-1.5 text-sm hover:bg-coral transition"
              >
                오늘
              </button>
              <button
                onClick={() => goWeek(7)}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-sm hover:bg-bone transition"
              >
                다음 주 ›
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setMonthCursor((m) => addMonthsToMonthKey(m, -1))}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-sm hover:bg-bone transition"
              >
                ‹ 이전 달
              </button>
              <button
                onClick={() => setMonthCursor(today.slice(0, 7))}
                className="rounded-full bg-ink text-white px-4 py-1.5 text-sm hover:bg-coral transition"
              >
                오늘
              </button>
              <button
                onClick={() => setMonthCursor((m) => addMonthsToMonthKey(m, 1))}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-sm hover:bg-bone transition"
              >
                다음 달 ›
              </button>
            </>
          )}

          <span className="relative">
            <button
              type="button"
              onClick={() => {
                setPickerCursor(viewMode === "month" ? monthCursor : weekStart.slice(0, 7));
                setShowDatePicker((v) => !v);
              }}
              className="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm hover:bg-bone transition"
            >
              📅{" "}
              {viewMode === "month"
                ? `${monthCursor.split("-")[0]}년 ${Number(monthCursor.split("-")[1])}월`
                : `${weekStart.split("-")[0]}년 ${Number(weekStart.split("-")[1])}월`}
            </button>
            {showDatePicker && (
              <DatePickerPopover
                monthKey={pickerCursor}
                today={today}
                selectedDateKey={viewMode === "month" ? `${monthCursor}-01` : weekStart}
                onMonthKeyChange={setPickerCursor}
                onPick={(dateKey) => {
                  setShowDatePicker(false);
                  if (viewMode === "month") {
                    setMonthCursor(dateKey.slice(0, 7));
                  } else {
                    router.push(`${basePath}?week=${dateKey}`);
                  }
                }}
                onClose={() => setShowDatePicker(false)}
              />
            )}
          </span>

          {effectiveCoaches.length > 1 && (
            <select
              value={coachFilter}
              onChange={(e) =>
                setCoachFilter(e.target.value === "all" ? "all" : Number(e.target.value))
              }
              className="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm outline-none"
            >
              <option value="all">코치 전체</option>
              {effectiveCoaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {viewMode === "week" && <p className="font-display text-lg">{formatWeekLabel(dateKeys)}</p>}
      </div>

      {/* 칸 색이 유일한 정보 인코딩이라 범례를 상시 노출한다(기존엔 각 칸에
          마우스를 올려야만 알 수 있었음). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 text-[11px] text-ink/50">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-100 border border-sky-400" />
          수업
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-200 border border-amber-500" />
          상담
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-500" />
          체험
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-violet-200 border border-violet-500" />
          개인 일정
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 border border-slate-600" />
          수업 불가
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-100 border border-red-400" />
          노쇼
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-line" />
          취소
        </span>
      </div>

      {/* 코치를 한 명만 선택하면 그 코치의 이번 주 전체를 한 번에 보여준다. */}
      {viewMode === "week" && (singleCoach ? (
        <>
          <div className="rounded-2xl bg-white border border-line/60 shadow-sm overflow-x-auto mb-4">
            <div
              className="grid"
              style={{
                gridTemplateColumns: `64px repeat(${dateKeys.length}, minmax(100px, 1fr))`,
                minWidth: `${64 + dateKeys.length * 110}px`,
              }}
            >
              <div className="col-span-full border-b border-line/60 bg-bone/50 px-3 py-2.5 text-center">
                <p className="font-display text-sm">
                  {singleCoach.name} 코치 · 이번 주 전체 ({formatWeekLabel(dateKeys)})
                </p>
              </div>

              <div className="border-b border-line/40 bg-bone/30" />
              {dateKeys.map((d, i) => {
                const isToday = d === today;
                const closed = dayHours[d]?.closed;
                return (
                  <div
                    key={d}
                    className={[
                      "border-b border-line/40 px-2 py-2 text-center",
                      isToday ? "bg-coral/10" : "bg-bone/30",
                    ].join(" ")}
                  >
                    <p className="text-xs font-medium truncate">
                      {WEEKDAY_LABELS[i]} {Number(d.split("-")[2])}
                    </p>
                    {closed && <p className="text-[9px] text-ink/30">휴무</p>}
                    {holidayMap[d] && !closed && (
                      <p className="text-[9px] text-coral/70 truncate">{holidayMap[d]}</p>
                    )}
                    {birthdayCoachNamesFor(d).length > 0 && (
                      <p className="text-[9px] text-gold-deep truncate">
                        🎂 {birthdayCoachNamesFor(d).join(", ")} 생일
                      </p>
                    )}
                    {(i === 5 || !!holidayMap[d]) &&
                      (() => {
                        const resolved = resolveDuty(d);
                        const label =
                          resolved === null
                            ? "당직 지정"
                            : resolved.coachId === null
                              ? "당직 없음"
                              : `당직 ${resolved.coachName}`;
                        return (
                          <button
                            type="button"
                            onClick={() => setDutyEditDate({ date: d, weekday: i })}
                            className={[
                              "text-[9px] truncate block w-full hover:underline",
                              resolved ? "text-coral/80" : "text-ink/30",
                            ].join(" ")}
                          >
                            {label}
                          </button>
                        );
                      })()}
                    {leavesFor(singleCoach.id, d).map((l) => (
                      <p key={l.id} className="text-[9px] text-amber-700 truncate" title={formatLeaveBadge(l)}>
                        {formatLeaveBadge(l)}
                      </p>
                    ))}
                  </div>
                );
              })}

              <div className="border-b border-line/40 bg-bone/30" />
              {dateKeys.map((d) => (
                <div key={d} className="border-b border-line/40 px-1 py-1 bg-white">
                  <DailyMemoBox date={d} value={dailyMemos[d] ?? ""} onCommit={saveDailyMemo} />
                </div>
              ))}

              {SCHEDULE_HOUR_ROWS.map((hour) => (
                <Fragment key={hour}>
                  <div className="border-b border-line/40 px-2 py-2 text-xs text-ink/50 text-right">
                    {hour}:00
                  </div>
                  {dateKeys.map((d) => {
                    const dh = dayHours[d];
                    const withinHours = !!dh && !dh.closed && hour >= dh.start && hour < dh.end;
                    const outsideWorkingHours =
                      withinHours && isOutsideWorkingHours(singleCoach.id, d, hour);
                    const key = `${d}-${singleCoach.id}-${hour}`;
                    const session = sessionMap.get(key);
                    const spanInfo = spanInfoMap.get(key);
                    if (spanInfo?.isFollower) return null;
                    return (
                      <div
                        key={d}
                        className={[
                          "border-b border-line/40 p-1",
                          outsideWorkingHours ? "bg-line/25" : "",
                        ].join(" ")}
                        style={spanInfo && spanInfo.span > 1 ? { gridRow: `span ${spanInfo.span}` } : undefined}
                        onDragOver={withinHours ? (e) => e.preventDefault() : undefined}
                        onDrop={
                          withinHours
                            ? (e) => handleDropOnCell(e, d, hour, singleCoach.id)
                            : undefined
                        }
                      >
                        {withinHours ? (
                          <SessionCellButton
                            session={session}
                            hour={hour}
                            goldenBellMemberIds={goldenBellMemberIds}
                            onEdit={setEditTarget}
                            onCreate={() => setCreateTarget({ date: d, hour, coachId: singleCoach.id })}
                            onEmptyContextMenu={(e) => openPasteMenu(e, d, hour, singleCoach.id)}
                            mergedSessions={spanInfo?.sessions}
                            onEditMerged={setMergedEditTarget}
                            onContextMenu={openQuickMenu}
                          />
                        ) : (
                          <div className="w-full rounded-lg px-2 py-1.5 text-center text-[11px] text-ink/15">
                            ·
                          </div>
                        )}
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
        </>
      ) : (
      /* 코치 전체 — 이번 주 전체를 한 화면에 보여주되, 요일마다 코치별로 세로 열을
         나눠서 배치한다(요일 > 코치 순 중첩 열). 열 수가 많아 화면 밖으로
         넘어가면 좌우 스크롤(드래그/스와이프)로 볼 수 있다. */
      (() => {
        if (visibleCoaches.length === 0) {
          return (
            <div className="rounded-2xl bg-white border border-line/60 shadow-sm px-5 py-10 text-center text-ink/40 text-sm">
              코치가 없어요.
            </div>
          );
        }

        const nCoaches = effectiveCoaches.length;
        const totalCols = dateKeys.length * nCoaches;
        const gridMinWidth = 64 + totalCols * 100;

        return (
          <div
            ref={allGridScrollRef}
            className="rounded-2xl bg-white border border-line/60 shadow-sm overflow-x-auto mb-4"
          >
            <div
              className="grid"
              style={{
                gridTemplateColumns: `64px repeat(${totalCols}, minmax(100px, 1fr))`,
                minWidth: `${gridMinWidth}px`,
              }}
            >
              <div className="col-span-full border-b border-line/60 bg-bone/50 px-3 py-2.5 text-center">
                <p className="font-display text-sm">이번 주 전체 ({formatWeekLabel(dateKeys)})</p>
              </div>

              <div className="border-b border-line/40 bg-bone/30" />
              {dateKeys.map((d, i) => {
                const isToday = d === today;
                const closed = dayHours[d]?.closed;
                return (
                  <div
                    key={d}
                    data-date={d}
                    style={{ gridColumn: `span ${nCoaches}` }}
                    className={[
                      "border-b border-l-2 border-ink/25 px-2 py-2 text-center",
                      isToday ? "bg-coral/10" : "bg-bone/30",
                    ].join(" ")}
                  >
                    <p className="text-xs font-medium truncate">
                      {WEEKDAY_LABELS[i]} {Number(d.split("-")[2])}
                    </p>
                    {closed && <p className="text-[9px] text-ink/30">휴무</p>}
                    {holidayMap[d] && !closed && (
                      <p className="text-[9px] text-coral/70 truncate">{holidayMap[d]}</p>
                    )}
                    {birthdayCoachNamesFor(d).length > 0 && (
                      <p className="text-[9px] text-gold-deep truncate">
                        🎂 {birthdayCoachNamesFor(d).join(", ")} 생일
                      </p>
                    )}
                    {(i === 5 || !!holidayMap[d]) &&
                      (() => {
                        const resolved = resolveDuty(d);
                        const label =
                          resolved === null
                            ? "당직 지정"
                            : resolved.coachId === null
                              ? "당직 없음"
                              : `당직 ${resolved.coachName}`;
                        return (
                          <button
                            type="button"
                            onClick={() => setDutyEditDate({ date: d, weekday: i })}
                            className={[
                              "text-[9px] truncate block w-full hover:underline",
                              resolved ? "text-coral/80" : "text-ink/30",
                            ].join(" ")}
                          >
                            {label}
                          </button>
                        );
                      })()}
                  </div>
                );
              })}

              <div className="border-b border-line/40 bg-bone/30" />
              {dateKeys.map((d) => (
                <div
                  key={d}
                  style={{ gridColumn: `span ${nCoaches}` }}
                  className="border-b border-l-2 border-ink/25 px-1 py-1 bg-white"
                >
                  <DailyMemoBox date={d} value={dailyMemos[d] ?? ""} onCommit={saveDailyMemo} />
                </div>
              ))}

              {nCoaches > 1 && (
                <>
                  <div className="border-b border-line/40 bg-bone/30" />
                  {dateKeys.map((d) =>
                    effectiveCoaches.map((c, ci) => {
                      const palette = coachColorMap.get(c.id);
                      return (
                        <div
                          key={`${d}-${c.id}`}
                          className={[
                            "border-b py-1 text-center",
                            ci === 0 ? "border-l-2 border-ink/25" : "border-l border-line/20",
                            palette?.header ?? "bg-bone/20",
                          ].join(" ")}
                        >
                          <p className={`text-[10px] font-medium truncate px-1 ${palette?.headerText ?? "text-ink/50"}`}>
                            {c.name}
                          </p>
                          {leavesFor(c.id, d).map((l) => (
                            <p
                              key={l.id}
                              className="text-[8px] text-amber-700 truncate px-1"
                              title={formatLeaveBadge(l)}
                            >
                              {formatLeaveBadge(l)}
                            </p>
                          ))}
                        </div>
                      );
                    }),
                  )}
                </>
              )}

              {SCHEDULE_HOUR_ROWS.map((hour) => (
                <Fragment key={hour}>
                  <div className="border-b border-line/40 px-2 py-2 text-xs text-ink/50 text-right">
                    {hour}:00
                  </div>
                  {dateKeys.map((d) => {
                    const dh = dayHours[d];
                    const withinHours = !!dh && !dh.closed && hour >= dh.start && hour < dh.end;
                    return effectiveCoaches.map((coach, ci) => {
                      const outsideWorkingHours =
                        withinHours && isOutsideWorkingHours(coach.id, d, hour);
                      const key = `${d}-${coach.id}-${hour}`;
                      const session = withinHours ? sessionMap.get(key) : undefined;
                      const spanInfo = withinHours ? spanInfoMap.get(key) : undefined;
                      if (spanInfo?.isFollower) return null;
                      return (
                        <div
                          key={`${d}-${coach.id}`}
                          className={[
                            "border-b p-1",
                            ci === 0 ? "border-l-2 border-ink/25" : "border-l border-line/20",
                            outsideWorkingHours ? "bg-line/25" : "",
                          ].join(" ")}
                          style={spanInfo && spanInfo.span > 1 ? { gridRow: `span ${spanInfo.span}` } : undefined}
                          onDragOver={withinHours ? (e) => e.preventDefault() : undefined}
                          onDrop={
                            withinHours ? (e) => handleDropOnCell(e, d, hour, coach.id) : undefined
                          }
                        >
                          {!withinHours ? (
                            <div className="w-full rounded-lg px-2 py-1.5 text-center text-[11px] text-ink/15">
                              ·
                            </div>
                          ) : (
                            <SessionCellButton
                              session={session}
                              hour={hour}
                              goldenBellMemberIds={goldenBellMemberIds}
                              onEdit={setEditTarget}
                              onCreate={() => setCreateTarget({ date: d, hour, coachId: coach.id })}
                              onEmptyContextMenu={(e) => openPasteMenu(e, d, hour, coach.id)}
                              mergedSessions={spanInfo?.sessions}
                              onEditMerged={setMergedEditTarget}
                              onContextMenu={openQuickMenu}
                            />
                          )}
                        </div>
                      );
                    });
                  })}
                </Fragment>
              ))}
            </div>
          </div>
        );
      })()
      ))}

      {viewMode === "month" && (
        <MonthView
          monthCursor={monthCursor}
          today={today}
          sessions={monthSessions}
          leaves={monthLeaves}
          loading={monthLoading}
          coaches={effectiveCoaches}
          coachFilter={coachFilter}
          onPickDay={(dateKey) => {
            setViewMode("week");
            router.push(`${basePath}?week=${dateKey}`);
          }}
          onPickSession={(session) => setEditTarget(session)}
          onCreateSlot={(date, hour, coachId) => setCreateTarget({ date, hour, coachId })}
        />
      )}

      {createTarget && (
        <CreateSessionModal
          date={createTarget.date}
          hour={createTarget.hour}
          maxHour={dayHours[createTarget.date]?.end ?? createTarget.hour + 1}
          coachId={createTarget.coachId}
          coaches={effectiveCoaches}
          members={members}
          onClose={() => setCreateTarget(null)}
          onCreated={async () => {
            setCreateTarget(null);
            setLoading(true);
            if (viewMode === "month") {
              await loadMonthData();
            } else {
              await refreshSessions();
            }
            setLoading(false);
          }}
        />
      )}

      {editTarget && (
        <EditSessionModal
          session={editTarget}
          coaches={effectiveCoaches}
          onClose={() => setEditTarget(null)}
          onChanged={async () => {
            setEditTarget(null);
            setLoading(true);
            await refreshSessions();
            setLoading(false);
          }}
        />
      )}

      {mergedEditTarget && (
        <EditMergedBlockModal
          sessions={mergedEditTarget}
          onClose={() => setMergedEditTarget(null)}
          onChanged={async () => {
            setMergedEditTarget(null);
            setLoading(true);
            await refreshSessions();
            setLoading(false);
          }}
        />
      )}

      {contextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu(null);
            }}
          />
          <div
            className="fixed z-50 min-w-[140px] overflow-hidden rounded-xl border border-line bg-white py-1.5 shadow-lg"
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 160),
              top: Math.min(contextMenu.y, window.innerHeight - 160),
            }}
          >
            {contextMenu.kind === "entry" &&
              (contextMenu.sessions[0].entry_type === "session" ||
                contextMenu.sessions[0].entry_type === "consultation" ||
                contextMenu.sessions[0].entry_type === "trial") && (
                <>
                  <button
                    onClick={() => copyToClipboard(contextMenu.sessions)}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                  >
                    복사
                  </button>
                  {contextMenu.sessions[0].entry_type === "session" &&
                    contextMenu.sessions[0].member_id !== null && (
                      <button
                        onClick={() => {
                          const memberId = contextMenu.sessions[0].member_id;
                          setContextMenu(null);
                          router.push(`/admin/members/${memberId}/pt-log`);
                        }}
                        className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                      >
                        PT 일지
                      </button>
                    )}
                  <button
                    onClick={() =>
                      quickPatch(contextMenu.sessions, {
                        status: contextMenu.sessions[0].status === "no_show" ? "reserved" : "no_show",
                      })
                    }
                    className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                  >
                    {contextMenu.sessions[0].status === "no_show" ? "노쇼 취소" : "노쇼 처리"}
                  </button>
                  <button
                    onClick={() =>
                      quickPatch(contextMenu.sessions, {
                        status: contextMenu.sessions[0].status === "cancelled" ? "reserved" : "cancelled",
                      })
                    }
                    className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                  >
                    {contextMenu.sessions[0].status === "cancelled" ? "취소 철회" : "취소 처리"}
                  </button>
                  <button
                    onClick={() => quickDelete(contextMenu.sessions)}
                    className="w-full px-4 py-2 text-left text-sm text-red-500 hover:bg-bone transition"
                  >
                    기록 삭제
                  </button>
                </>
              )}
            {contextMenu.kind === "entry" && contextMenu.sessions[0].entry_type === "memo" && (
              <>
                <button
                  onClick={() => copyToClipboard(contextMenu.sessions)}
                  className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                >
                  복사
                </button>
                <button
                  onClick={() =>
                    quickPatch(contextMenu.sessions, {
                      status: contextMenu.sessions[0].status === "done" ? "reserved" : "done",
                    })
                  }
                  className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                >
                  {contextMenu.sessions[0].status === "done" ? "완료 취소" : "완료 처리"}
                </button>
                <button
                  onClick={() => quickDelete(contextMenu.sessions)}
                  className="w-full px-4 py-2 text-left text-sm text-red-500 hover:bg-bone transition"
                >
                  삭제
                </button>
              </>
            )}
            {contextMenu.kind === "entry" && contextMenu.sessions[0].entry_type === "blocked" && (
              <>
                <button
                  onClick={() => copyToClipboard(contextMenu.sessions)}
                  className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
                >
                  복사
                </button>
                <button
                  onClick={() => quickDelete(contextMenu.sessions)}
                  className="w-full px-4 py-2 text-left text-sm text-red-500 hover:bg-bone transition"
                >
                  삭제
                </button>
              </>
            )}
            {contextMenu.kind === "empty" && (
              <button
                onClick={() => pasteClipboard(contextMenu.date, contextMenu.hour, contextMenu.coachId)}
                className="w-full px-4 py-2 text-left text-sm hover:bg-bone transition"
              >
                여기에 붙여넣기
              </button>
            )}
          </div>
        </>
      )}

      {dutyEditDate && (
        <DutyEditModal
          date={dutyEditDate.date}
          dateLabel={`${Number(dutyEditDate.date.split("-")[1])}/${Number(dutyEditDate.date.split("-")[2])}(${WEEKDAY_LABELS[dutyEditDate.weekday]})`}
          coaches={effectiveCoaches}
          resolved={resolveDuty(dutyEditDate.date)}
          hasOverride={dutyEditDate.date in dutyOverridesState}
          onClose={() => setDutyEditDate(null)}
          onAssign={assignDutyOverride}
        />
      )}

      {loading && (
        <p className="text-xs text-ink/40 mt-2">불러오는 중...</p>
      )}
    </div>
  );
}

/** 연도·월 드롭다운 대신 쓰는 날짜 선택 팝오버. 원하는 년/월로 이동하고
    특정 날짜를 직접 눌러 고를 수 있다. */
function DatePickerPopover({
  monthKey,
  today,
  selectedDateKey,
  onMonthKeyChange,
  onPick,
  onClose,
}: {
  monthKey: string;
  today: string;
  selectedDateKey: string;
  onMonthKeyChange: (nextMonthKey: string) => void;
  onPick: (dateKey: string) => void;
  onClose: () => void;
}) {
  const weeks = useMemo(() => buildCalendarWeeks(monthKey), [monthKey]);
  const [year, month] = monthKey.split("-").map(Number);
  // 화살표로 달만 한 칸씩 넘기면 연도를 건너뛰기까지 여러 번 눌러야 해서,
  // 연도는 네이티브 select(모바일에서 다이얼/휠처럼 동작)로 바로 고를 수
  // 있게 한다.
  const todayYear = Number(today.split("-")[0]);
  const YEAR_RANGE = 6;
  const years = Array.from({ length: YEAR_RANGE * 2 + 1 }, (_, i) => todayYear - YEAR_RANGE + i);
  return (
    <>
      {/* 팝오버 바깥을 누르면 닫히도록, 화면 전체를 덮는 투명 오버레이를 깐다. */}
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute z-50 mt-2 w-72 rounded-2xl border border-line/60 bg-white shadow-lg p-3">
        <div className="flex items-center justify-center gap-1.5 mb-2">
          <select
            value={year}
            onChange={(e) => onMonthKeyChange(`${e.target.value}-${pad2(month)}`)}
            className="rounded-lg border border-line px-2 py-1 text-sm outline-none bg-white"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onMonthKeyChange(addMonthsToMonthKey(monthKey, -1))}
            className="rounded-full w-7 h-7 flex items-center justify-center text-ink/50 hover:bg-bone transition"
          >
            ‹
          </button>
          <p className="font-display text-sm w-10 text-center">{month}월</p>
          <button
            type="button"
            onClick={() => onMonthKeyChange(addMonthsToMonthKey(monthKey, 1))}
            className="rounded-full w-7 h-7 flex items-center justify-center text-ink/50 hover:bg-bone transition"
          >
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] text-ink/40 mb-1">
          {WEEKDAY_LABELS.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {weeks.flat().map((cell) => (
            <button
              key={cell.key}
              type="button"
              onClick={() => onPick(cell.dateKey)}
              className={[
                "aspect-square rounded-full text-xs transition",
                !cell.inMonth ? "text-ink/25 hover:bg-bone" : "hover:bg-bone",
                cell.dateKey === today ? "font-semibold text-coral" : "",
                cell.dateKey === selectedDateKey ? "bg-coral text-white hover:bg-coral" : "",
              ].join(" ")}
            >
              {cell.day}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

// 9~21시 13타임을 4·4·5로 3줄에 나눠 보여준다(코치를 한 명만 볼 때, 칸 하나에
// 그날 시간대를 전부 압축해서 보여주기 위함).
const MONTH_SINGLE_COACH_HOUR_ROWS: number[][] = [
  SCHEDULE_HOUR_ROWS.slice(0, 4),
  SCHEDULE_HOUR_ROWS.slice(4, 8),
  SCHEDULE_HOUR_ROWS.slice(8, 13),
];

/** "코치 전체"로 볼 때의 날짜 칸 내용 — 코치별 수업수를 한 줄로 압축해서
    보여준다(코치가 늘어나도 세로 공간을 차지하지 않게). 총 수업수는 이
    칸이 아니라 날짜 숫자 옆에 표시한다(MonthView 참고). 개별 일정은
    자세히 보려면 날짜를 눌러 주간 보기로 이동하게 한다. */
function AllCoachesDayCellContent({
  coaches,
  daySessions,
  dayLeaves,
}: {
  coaches: CoachRow[];
  daySessions: SessionWithMember[];
  dayLeaves: CoachLeaveEntry[];
}) {
  const countsByCoach = new Map<number, number>();
  for (const s of daySessions) {
    if (s.entry_type !== "session") continue;
    countsByCoach.set(s.coach_id, (countsByCoach.get(s.coach_id) ?? 0) + 1);
  }
  if (coaches.length === 0) return null;
  const summary = coaches.map((c) => `${c.name} ${countsByCoach.get(c.id) ?? 0}`).join("  ");
  const leaveSummary = dayLeaves.map((l) => `${l.coachName} ${formatLeaveBadge(l)}`).join(", ");
  return (
    <div className="text-[9px] leading-tight">
      <p className="truncate text-ink/60" title={summary}>
        {summary}
      </p>
      {dayLeaves.length > 0 && (
        <p className="truncate text-coral/70" title={leaveSummary}>
          휴무 {dayLeaves.map((l) => l.coachName).join(",")}
        </p>
      )}
    </div>
  );
}

/** 코치를 한 명만 볼 때의 날짜 칸 내용 — "+N건 더보기" 없이 9~21시를 4·4·5
    3줄로 압축해, 그날 진행하는 모든 시간대를 한 칸 안에서 바로 볼 수 있게
    한다. 시간 표시도 "12:00" 대신 "12시"로 줄여 좁은 칸에 맞춘다. 일정이
    있는 시간을 누르면 상세 모달이, 빈 시간을 누르면 그 자리에 바로 새
    일정을 잡을 수 있는 등록 창이 뜬다(주간 보기의 "+9시 추가"와 동일). */
function SingleCoachDayCellContent({
  daySessions,
  onPickSession,
  onCreateSlot,
}: {
  daySessions: SessionWithMember[];
  onPickSession: (session: SessionWithMember) => void;
  onCreateSlot: (hour: number) => void;
}) {
  const sessionByHour = new Map(daySessions.map((s) => [s.session_hour, s]));
  return (
    <div className="space-y-0.5">
      {MONTH_SINGLE_COACH_HOUR_ROWS.map((hours, rowIndex) => (
        <div
          key={rowIndex}
          className="grid gap-0.5"
          style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}
        >
          {hours.map((h) => {
            const s = sessionByHour.get(h);
            return (
              <button
                key={h}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (s) onPickSession(s);
                  else onCreateSlot(h);
                }}
                title={s ? `${h}시 ${entryIcon(s)}${entryMainLabel(s)}` : `${h}시 · 새 일정 추가`}
                className={[
                  "rounded px-0.5 py-0.5 text-[8px] leading-tight truncate border",
                  s ? entryStyle(s) : "border-line/30 text-ink/35 hover:border-coral/40 hover:text-coral",
                ].join(" ")}
              >
                {s ? entryMainLabel(s) || `${h}시` : `${h}시`}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** 한 달 전체를 한눈에 보는 달력 형태 보기. "코치 전체"로 볼 때는 날짜
    칸마다 코치별 수업수를 한 줄로, 그날 총 수업수는 날짜 숫자 옆에,
    휴무는 그 아래 압축해서 보여준다. 코치를 한 명만 고르면 그날 9~21시
    전체 시간대를 4·4·5 3줄로 압축해 한 칸 안에서 바로 볼 수 있다.
    일정을 누르면 주간 보기와 똑같은 상세 모달이 뜨고, 빈 시간칸을
    누르면 그 자리에 바로 새 일정을 등록할 수 있다. 칸의 나머지 빈
    공간(날짜 숫자, 코치별 수업수 줄 등)을 누르면 그 주의 주간 보기로
    바로 이동한다. */
function MonthView({
  monthCursor,
  today,
  sessions,
  leaves,
  loading,
  coaches,
  coachFilter,
  onPickDay,
  onPickSession,
  onCreateSlot,
}: {
  monthCursor: string;
  today: string;
  sessions: SessionWithMember[] | null;
  leaves: Record<string, CoachLeaveEntry[]>;
  loading: boolean;
  coaches: CoachRow[];
  coachFilter: number | "all";
  onPickDay: (dateKey: string) => void;
  onPickSession: (session: SessionWithMember) => void;
  onCreateSlot: (date: string, hour: number, coachId: number) => void;
}) {
  const weeks = useMemo(() => buildCalendarWeeks(monthCursor), [monthCursor]);
  const isSingleCoach = coachFilter !== "all";

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, SessionWithMember[]>();
    for (const s of sessions ?? []) {
      if (s.status === "cancelled") continue;
      if (isSingleCoach && s.coach_id !== coachFilter) continue;
      const list = map.get(s.session_date) ?? [];
      list.push(s);
      map.set(s.session_date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.session_hour - b.session_hour || a.session_minute - b.session_minute);
    }
    return map;
  }, [sessions, isSingleCoach, coachFilter]);

  // 모바일·태블릿처럼 화면이 좁을 때는 7일 칸을 억지로 욱여넣어 글자가
  // 뭉개지는 대신, 칸마다 최소 너비를 보장하고 옆으로 슬라이드(가로 스크롤)해서
  // 보게 한다. 화면이 이 최소 너비보다 넓으면(대부분의 데스크톱) 평소처럼
  // 스크롤 없이 7일이 한 화면에 꽉 찬다.
  const minColumnWidth = isSingleCoach ? 150 : 120;
  return (
    <div className="rounded-2xl bg-white border border-line/60 shadow-sm p-3 mb-4">
      {loading && <p className="text-xs text-ink/40 mb-2">불러오는 중...</p>}
      <div className="overflow-x-auto">
        <div style={{ minWidth: `${minColumnWidth * 7}px` }}>
          <div className="grid grid-cols-7 text-center text-xs text-ink/50 mb-1">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {weeks.flat().map((cell) => {
              const daySessions = sessionsByDate.get(cell.dateKey) ?? [];
              const isToday = cell.dateKey === today;
              const weekday = (new Date(`${cell.dateKey}T00:00:00Z`).getUTCDay() + 6) % 7; // 0=월 ~ 6=일
              const isSunday = weekday === 6;
              const totalCount = daySessions.filter((s) => s.entry_type === "session").length;
              return (
                <div
                  key={cell.key}
                  onClick={() => onPickDay(cell.dateKey)}
                  className={[
                    "rounded-lg border p-1 align-top cursor-pointer transition hover:border-coral/40",
                    isSingleCoach ? "min-h-[108px]" : "min-h-[68px]",
                    cell.inMonth ? "border-line/40" : "border-transparent bg-bone/20",
                    isToday ? "ring-2 ring-coral/50" : "",
                  ].join(" ")}
                >
                  <div className="flex items-center gap-1 mb-1">
                    <span
                      className={[
                        "text-xs font-medium rounded-full w-5 h-5 flex items-center justify-center transition",
                        !cell.inMonth ? "text-ink/25" : isSunday ? "text-red-400" : "text-ink/70",
                        isToday ? "bg-coral text-white" : "",
                      ].join(" ")}
                    >
                      {cell.day}
                    </span>
                    {totalCount > 0 && <span className="text-[10px] font-medium text-ink/40">{totalCount}</span>}
                  </div>

                  {isSingleCoach ? (
                    <SingleCoachDayCellContent
                      daySessions={daySessions}
                      onPickSession={onPickSession}
                      onCreateSlot={(hour) => onCreateSlot(cell.dateKey, hour, coachFilter as number)}
                    />
                  ) : cell.inMonth ? (
                    <>
                      <AllCoachesDayCellContent
                        coaches={coaches}
                        daySessions={daySessions}
                        dayLeaves={leaves[cell.dateKey] ?? []}
                      />
                      {/* 상담·개인 일정 등 "수업수"에 안 잡히는 항목은 코치별로 세로 열을
                          나눠 보여준다. 한 줄로 쌓으면 짧은 글자에도 칸 너비를 다 차지해
                          빈 공간이 많이 남으므로, 코치 수만큼 열을 나눠 옆으로 배치해
                          가로 공간을 활용한다(열 순서는 위 코치별 수업수 요약과 동일). */}
                      {(() => {
                        const nonSessionEntries = daySessions.filter((s) => s.entry_type !== "session");
                        if (nonSessionEntries.length === 0 || coaches.length === 0) return null;
                        const byCoach = new Map<number, SessionWithMember[]>();
                        for (const s of nonSessionEntries) {
                          const list = byCoach.get(s.coach_id) ?? [];
                          list.push(s);
                          byCoach.set(s.coach_id, list);
                        }
                        for (const list of byCoach.values()) {
                          list.sort(
                            (a, b) => a.session_hour - b.session_hour || a.session_minute - b.session_minute
                          );
                        }
                        return (
                          <div
                            className="grid gap-0.5 mt-0.5 border-t border-line/30 pt-0.5"
                            style={{ gridTemplateColumns: `repeat(${coaches.length}, minmax(0, 1fr))` }}
                          >
                            {coaches.map((c) => (
                              <div key={c.id} className="space-y-0.5">
                                {(byCoach.get(c.id) ?? []).map((s) => (
                                  <button
                                    key={s.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onPickSession(s);
                                    }}
                                    title={`${c.name} · ${formatHourMinute(s.session_hour, s.session_minute)} ${entryMainLabel(s)}`}
                                    className={[
                                      "block w-full rounded px-0.5 py-0.5 text-left text-[8px] leading-tight border",
                                      entryStyle(s),
                                    ].join(" ")}
                                  >
                                    <span className="block font-medium">
                                      {s.session_hour}시 {entryIcon(s)}
                                    </span>
                                    <span className="block break-words">{entryMainLabel(s)}</span>
                                  </button>
                                ))}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// 1주(이번 주만)부터 12주까지 한 주 단위로 고를 수 있게 다이얼(네이티브 select)에
// 12개 전부 넣는다 — 이전엔 1/4/8/12주만 골라 쓸 수 있었다.
const DURATION_OPTIONS: Array<{ value: string; weeks: number; label: string }> = Array.from(
  { length: 12 },
  (_, i) => {
    const weeks = i + 1;
    return { value: String(weeks), weeks, label: weeks === 1 ? "이번 주만" : `${weeks}주간` };
  },
);

const NEW_CONTACT = "__new__";

function CreateSessionModal({
  date,
  hour,
  maxHour,
  coachId,
  coaches,
  members,
  onClose,
  onCreated,
}: {
  date: string;
  hour: number;
  maxHour: number;
  coachId: number;
  coaches: CoachRow[];
  members: MemberWithProgress[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [category, setCategory] = useState<SessionEntryType>("session");
  const [ptType, setPtType] = useState<PtType>("1:1");
  const [selectedCoachId, setSelectedCoachId] = useState(coachId);
  const [showOtherCoachMembers, setShowOtherCoachMembers] = useState(false);
  const [memberId, setMemberId] = useState<number | "">("");
  const [useNewContact, setUseNewContact] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [memo, setMemo] = useState("");
  const [endHour, setEndHour] = useState(hour + 1);
  const [weekdays, setWeekdays] = useState<Set<number>>(new Set());
  const [duration, setDuration] = useState("1");
  const [minute, setMinute] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const endHourOptions = Array.from(
    { length: Math.max(0, maxHour - hour) },
    (_, i) => hour + 1 + i,
  );
  const hoursInRange = Array.from({ length: endHour - hour }, (_, i) => hour + i);

  function switchCategory(next: SessionEntryType) {
    setCategory(next);
    setMemberId("");
    setUseNewContact(false);
    setNewName("");
    setNewPhone("");
    setError(null);
  }

  function toggleWeekday(idx: number) {
    setWeekdays((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  const scopedMembers = members.filter(
    (m) => showOtherCoachMembers || m.coach_id === selectedCoachId,
  );
  const registeredMembers = scopedMembers.filter((m) => m.total_sessions > 0);
  const waitingMembers = scopedMembers.filter((m) => m.total_sessions === 0);

  function computeOccurrences(): string[] {
    if (weekdays.size === 0) return [date];
    const weeks = DURATION_OPTIONS.find((d) => d.value === duration)?.weeks ?? 1;
    const monday = mondayOfWeek(date);
    const result = new Set<string>();
    for (let w = 0; w < weeks; w++) {
      for (const wd of weekdays) {
        const occDate = addDaysToKey(monday, w * 7 + wd);
        if (occDate >= date) result.add(occDate);
      }
    }
    return Array.from(result).sort();
  }

  async function handleSubmit() {
    setError(null);
    if (category === "session" && !memberId) {
      setError("회원을 선택해주세요.");
      return;
    }
    if (category === "consultation") {
      if (useNewContact) {
        if (!newName.trim()) {
          setError("상담자 이름을 입력해주세요.");
          return;
        }
      } else if (!memberId) {
        setError("상담자를 선택하거나 새로 등록해주세요.");
        return;
      }
    }
    if (category === "trial") {
      if (useNewContact) {
        if (!newName.trim()) {
          setError("체험 회원 이름을 입력해주세요.");
          return;
        }
      } else if (!memberId) {
        setError("체험 회원을 선택하거나 새로 등록해주세요.");
        return;
      }
    }
    if (category === "memo" && !memo.trim()) {
      setError("메모 내용을 입력해주세요.");
      return;
    }

    const occurrences = computeOccurrences();
    const hoursToCreate = category === "memo" || category === "blocked" ? hoursInRange : [hour];
    setSubmitting(true);

    let resolvedMemberId = typeof memberId === "number" ? memberId : undefined;
    const results: Array<{ date: string; hour: number; ok: boolean; error?: string }> = [];

    try {
      for (const occDate of occurrences) {
        for (const occHour of hoursToCreate) {
          const body: Record<string, unknown> = {
            entryType: category,
            coachId: selectedCoachId,
            date: occDate,
            hour: occHour,
            minute,
            memo,
          };
          if (category === "session") {
            body.memberId = resolvedMemberId;
            body.ptType = ptType;
          } else if (category === "consultation" || category === "trial") {
            if (resolvedMemberId) {
              body.memberId = resolvedMemberId;
            } else {
              body.newName = newName;
              body.newPhone = newPhone;
            }
          }

          const res = await fetch("/api/admin/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            results.push({ date: occDate, hour: occHour, ok: true });
            if (
              (category === "consultation" || category === "trial") &&
              !resolvedMemberId &&
              data.session?.member_id
            ) {
              resolvedMemberId = data.session.member_id;
            }
          } else {
            results.push({ date: occDate, hour: occHour, ok: false, error: data.error });
          }
        }
      }
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    const failCount = results.filter((r) => !r.ok).length;

    if (results.length === 1) {
      if (failCount > 0) {
        setError(results[0].error ?? "등록에 실패했습니다.");
        return;
      }
      onCreated();
      return;
    }

    const successCount = results.length - failCount;
    if (failCount > 0) {
      const failDates = results
        .filter((r) => !r.ok)
        .map((r) => `${r.date} ${r.hour}:00(${r.error ?? "실패"})`)
        .join(", ");
      alert(`${successCount}건 등록 완료, ${failCount}건 실패\n${failDates}`);
    } else {
      alert(`${successCount}건 등록 완료`);
    }
    onCreated();
  }

  return (
    <ModalShell title={`새 일정 — ${date} ${formatHourMinute(hour, minute)}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-5 gap-1 rounded-full bg-bone/70 p-1 text-[11px]">
          {(Object.keys(CATEGORY_LABELS) as SessionEntryType[]).map((cat) => (
            <button
              key={cat}
              onClick={() => switchCategory(cat)}
              className={[
                "rounded-full py-1.5 px-0.5 font-medium transition text-center whitespace-nowrap",
                category === cat ? "bg-coral text-white shadow-sm" : "text-ink/60",
              ].join(" ")}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <label className="flex items-center justify-end gap-1 text-xs text-ink/50">
          {hour}시
          <input
            type="number"
            min={0}
            max={59}
            step={5}
            value={minute}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isInteger(v)) setMinute(Math.min(59, Math.max(0, v)));
            }}
            className="w-14 rounded-lg border border-line px-2 py-1 text-sm text-ink outline-none focus:border-coral"
          />
          분
        </label>

        {coaches.length > 1 && (
          <div>
            <label className="block text-sm font-medium mb-1.5">담당 코치</label>
            <select
              value={selectedCoachId}
              onChange={(e) => {
                setSelectedCoachId(Number(e.target.value));
                setMemberId("");
              }}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            >
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <label className="mt-2 flex items-center gap-1.5 text-xs text-ink/60">
              <input
                type="checkbox"
                checked={showOtherCoachMembers}
                onChange={(e) => setShowOtherCoachMembers(e.target.checked)}
              />
              다른 코치 회원도 표시
            </label>
          </div>
        )}

        {category === "session" && (
          <>
            <div>
              <label className="block text-sm font-medium mb-1.5">수업 형태</label>
              <div className="flex gap-1 rounded-full bg-bone/70 p-1 text-sm">
                {(["1:1", "2:1"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setPtType(t)}
                    className={[
                      "flex-1 rounded-full py-1.5 font-medium transition",
                      ptType === t ? "bg-coral text-white shadow-sm" : "text-ink/60",
                    ].join(" ")}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">회원 선택</label>
              <select
                value={memberId}
                onChange={(e) => {
                  const id = e.target.value ? Number(e.target.value) : "";
                  setMemberId(id);
                  const selected = registeredMembers.find((m) => m.id === id);
                  if (selected) setPtType(selected.latest_pt_type);
                }}
                className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
              >
                <option value="">선택해주세요</option>
                {registeredMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {category === "consultation" && (
          <div>
            <label className="block text-sm font-medium mb-1.5">상담 대상</label>
            <select
              value={useNewContact ? NEW_CONTACT : memberId}
              onChange={(e) => {
                if (e.target.value === NEW_CONTACT) {
                  setUseNewContact(true);
                  setMemberId("");
                } else {
                  setUseNewContact(false);
                  setMemberId(e.target.value ? Number(e.target.value) : "");
                }
              }}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            >
              <option value="">선택해주세요</option>
              {waitingMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value={NEW_CONTACT}>+ 새 상담자 등록</option>
            </select>
            {useNewContact && (
              <div className="mt-2 space-y-2">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="이름"
                  className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
                />
                <input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="연락처 (선택)"
                  className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
                />
              </div>
            )}
          </div>
        )}

        {category === "trial" && (
          <div>
            <label className="block text-sm font-medium mb-1.5">체험 대상</label>
            <select
              value={useNewContact ? NEW_CONTACT : memberId}
              onChange={(e) => {
                if (e.target.value === NEW_CONTACT) {
                  setUseNewContact(true);
                  setMemberId("");
                } else {
                  setUseNewContact(false);
                  setMemberId(e.target.value ? Number(e.target.value) : "");
                }
              }}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            >
              <option value="">선택해주세요</option>
              {waitingMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value={NEW_CONTACT}>+ 새 체험 회원 등록</option>
            </select>
            {useNewContact && (
              <div className="mt-2 space-y-2">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="이름"
                  className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
                />
                <input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="연락처 (선택)"
                  className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
                />
              </div>
            )}
            <p className="text-xs text-ink/40 mt-1.5">
              결제(패키지 등록) 전까지는 회원 관리 목록에 보이지 않다가, 등록하면 이 체험 기록이 그대로
              이어붙어 나타나요.
            </p>
          </div>
        )}

        {(category === "session" || category === "consultation" || category === "trial") && (
          <div>
            <label className="block text-sm font-medium mb-1.5">메모</label>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
              placeholder="선택 입력"
            />
          </div>
        )}

        {category === "memo" && (
          <div>
            <label className="block text-sm font-medium mb-1.5">메모 내용</label>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              autoFocus
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
              placeholder="예: 개인 운동 시간, 외부 일정 등"
            />
            <p className="text-xs text-ink/40 mt-1.5">
              회원 예약 없이 이 시간대를 비워두고 싶을 때 사용하세요.
            </p>
          </div>
        )}

        {category === "blocked" && (
          <div>
            <label className="block text-sm font-medium mb-1.5">사유</label>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              autoFocus
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
              placeholder="예: 병가, 휴가 등 (선택 입력)"
            />
            <p className="text-xs text-ink/40 mt-1.5">
              해당 시간에 예약이 들어오지 않도록 막아둡니다.
            </p>
          </div>
        )}

        {(category === "memo" || category === "blocked") && endHourOptions.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-1.5">종료 시간</label>
            <select
              value={endHour}
              onChange={(e) => setEndHour(Number(e.target.value))}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            >
              {endHourOptions.map((eh) => (
                <option key={eh} value={eh}>
                  {eh}:00
                </option>
              ))}
            </select>
            <p className="text-xs text-ink/40 mt-1.5">
              {hour}:00부터 {endHour}:00 전까지 시간대를 한 번에 등록합니다.
            </p>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-1.5">고정 요일</label>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label, idx) => (
              <button
                key={label}
                onClick={() => toggleWeekday(idx)}
                className={[
                  "rounded-lg border py-1.5 text-xs font-medium transition",
                  weekdays.has(idx)
                    ? "bg-ink text-white border-ink"
                    : "border-line text-ink/60 hover:bg-bone",
                ].join(" ")}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink/40 mt-1.5">
            선택한 요일에 매주 반복 등록합니다. (선택하지 않으면 이 날짜에만 등록)
          </p>
        </div>

        {weekdays.size > 0 && (
          <div>
            <label className="block text-sm font-medium mb-1.5">반복 기간</label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {error && <p className="text-sm text-coral">{error}</p>}

        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 rounded-full border border-line py-2.5 font-medium hover:bg-bone transition"
          >
            닫기
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="flex-1 rounded-full bg-ink text-white py-2.5 font-medium hover:bg-coral transition disabled:opacity-50"
          >
            {submitting ? "저장 중..." : "예약 추가"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/** 일정 상세 모달에서 드래그 대신(또는 함께) 쓸 수 있는 명시적 "이동" 폼 —
    날짜·시간·코치를 직접 골라 다른 칸으로 옮긴다. */
function MoveSessionSection({
  coaches,
  showMove,
  onToggle,
  moveDate,
  onMoveDateChange,
  moveHour,
  onMoveHourChange,
  moveCoachId,
  onMoveCoachIdChange,
  submitting,
  onMove,
}: {
  coaches: CoachRow[];
  showMove: boolean;
  onToggle: (next: boolean) => void;
  moveDate: string;
  onMoveDateChange: (v: string) => void;
  moveHour: number;
  onMoveHourChange: (v: number) => void;
  moveCoachId: number;
  onMoveCoachIdChange: (v: number) => void;
  submitting: boolean;
  onMove: () => void;
}) {
  if (!showMove) {
    return (
      <button
        type="button"
        onClick={() => onToggle(true)}
        className="w-full rounded-full border border-line py-2.5 text-sm font-medium hover:border-coral/40 hover:text-coral transition"
      >
        📅 다른 날짜·시간으로 이동
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-2xl border border-line/60 bg-bone/30 p-3">
      <p className="text-sm font-medium">이동할 날짜·시간</p>
      <div className="grid grid-cols-2 gap-2">
        {/* 날짜 입력칸은 브라우저 기본 UI(달력 아이콘 등) 때문에 실제 내용
            너비가 grid의 1fr 몫보다 커질 수 있어, min-w-0이 없으면 이 칸이
            더 넓어지고 옆 시간 select 칸이 눌려 두 칸이 반반으로 안 맞는다. */}
        <input
          type="date"
          value={moveDate}
          onChange={(e) => onMoveDateChange(e.target.value)}
          className="w-full min-w-0 rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
        />
        <select
          value={moveHour}
          onChange={(e) => onMoveHourChange(Number(e.target.value))}
          className="w-full min-w-0 rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
        >
          {SCHEDULE_HOUR_ROWS.map((h) => (
            <option key={h} value={h}>
              {h}:00
            </option>
          ))}
        </select>
      </div>
      {coaches.length > 1 && (
        <select
          value={moveCoachId}
          onChange={(e) => onMoveCoachIdChange(Number(e.target.value))}
          className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
        >
          {coaches.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onToggle(false)}
          className="flex-1 rounded-full border border-line py-2 text-sm hover:bg-bone transition"
        >
          취소
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={onMove}
          className="flex-1 rounded-full bg-ink text-white py-2 text-sm font-medium hover:bg-coral transition disabled:opacity-50"
        >
          이동
        </button>
      </div>
    </div>
  );
}

function EditSessionModal({
  session,
  coaches,
  onClose,
  onChanged,
}: {
  session: SessionWithMember;
  coaches: CoachRow[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [memo, setMemo] = useState(session.memo);
  const [coachId, setCoachId] = useState(session.coach_id);
  const [ptType, setPtType] = useState<PtType>(session.pt_type);
  const [minute, setMinute] = useState(session.session_minute);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMove, setShowMove] = useState(false);
  const [moveDate, setMoveDate] = useState(session.session_date);
  const [moveHour, setMoveHour] = useState(session.session_hour);
  const [moveCoachId, setMoveCoachId] = useState(session.coach_id);
  const [memberSessions, setMemberSessions] = useState<SessionWithMember[] | null>(null);
  const [selectedOtherIds, setSelectedOtherIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // PT 수업 칸을 열면, 그 회원이 다른 날짜·시간에도 예약이 잡혀 있는지 바로
  // 보이도록 예약 내역을 함께 불러온다.
  useEffect(() => {
    if (session.entry_type !== "session" || session.member_id === null) return;
    let cancelled = false;
    fetch(`/api/admin/members/${session.member_id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setMemberSessions(data.sessions ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session.entry_type, session.member_id]);

  async function patch(body: Record<string, unknown>) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "처리 중 오류가 발생했습니다.");
        return;
      }
      onChanged();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!confirm("이 일정을 완전히 삭제할까요?")) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/sessions/${session.id}`, { method: "DELETE" });
      if (res.ok) onChanged();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteOther(id: number, dateLabel: string) {
    if (!confirm(`${dateLabel} 예약을 삭제할까요?`)) return;
    const res = await fetch(`/api/admin/sessions/${id}`, { method: "DELETE" });
    if (res.ok) {
      setMemberSessions((prev) => (prev ? prev.filter((s) => s.id !== id) : prev));
      setSelectedOtherIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      onChanged();
    }
  }

  function toggleOtherSelected(id: number) {
    setSelectedOtherIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDeleteOther() {
    const ids = Array.from(selectedOtherIds);
    if (ids.length === 0) return;
    if (!confirm(`선택한 예약 ${ids.length}건을 삭제할까요?`)) return;
    setBulkDeleting(true);
    try {
      const results = await Promise.all(
        ids.map((id) => fetch(`/api/admin/sessions/${id}`, { method: "DELETE" })),
      );
      const deletedIds = new Set(ids.filter((_, i) => results[i].ok));
      setMemberSessions((prev) => (prev ? prev.filter((s) => !deletedIds.has(s.id)) : prev));
      setSelectedOtherIds((prev) => {
        const next = new Set(prev);
        deletedIds.forEach((id) => next.delete(id));
        return next;
      });
      onChanged();
    } finally {
      setBulkDeleting(false);
    }
  }

  const otherUpcomingSessions =
    memberSessions === null
      ? null
      : memberSessions
          .filter((s) => s.id !== session.id && s.session_date >= koreaTodayKey())
          .sort((a, b) => a.session_date.localeCompare(b.session_date) || a.session_hour - b.session_hour);

  if (isSimpleEntry(session)) {
    return (
      <ModalShell
        title={`${CATEGORY_LABELS[session.entry_type]} — ${session.session_date} ${formatHourMinute(session.session_hour, session.session_minute)}`}
        onClose={onClose}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">
              {session.entry_type === "blocked" ? "사유" : "메모 내용"}
            </label>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            />
          </div>
          {error && <p className="text-sm text-coral">{error}</p>}
          <button
            disabled={submitting}
            onClick={() => patch({ memo })}
            className="w-full rounded-full bg-ink text-white py-2.5 text-sm font-medium hover:bg-coral transition disabled:opacity-50"
          >
            저장
          </button>

          {session.entry_type === "memo" && (
            <button
              disabled={submitting}
              onClick={() => patch({ status: session.status === "done" ? "reserved" : "done" })}
              className="w-full rounded-full border border-line py-2.5 text-sm hover:bg-bone transition disabled:opacity-50"
            >
              {session.status === "done" ? "완료 취소" : "완료 처리"}
            </button>
          )}

          <MoveSessionSection
            coaches={coaches}
            showMove={showMove}
            onToggle={setShowMove}
            moveDate={moveDate}
            onMoveDateChange={setMoveDate}
            moveHour={moveHour}
            onMoveHourChange={setMoveHour}
            moveCoachId={moveCoachId}
            onMoveCoachIdChange={setMoveCoachId}
            submitting={submitting}
            onMove={() => patch({ date: moveDate, hour: moveHour, coachId: moveCoachId })}
          />

          <button
            disabled={submitting}
            onClick={handleDelete}
            className="w-full text-sm text-red-500 hover:underline"
          >
            삭제
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      title={`${session.member_name} — ${session.session_date} ${formatHourMinute(session.session_hour, minute)}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-ink/60">
            {session.entry_type === "consultation" && (
              <span className="mr-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                상담
              </span>
            )}
            {session.entry_type === "trial" && (
              <span className="mr-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                체험
              </span>
            )}
            현재 상태: <span className="font-medium text-ink">{STATUS_LABEL[session.status]}</span>
            {progressLabel(session) && (
              <span className="ml-2 text-ink/50">· 회차 {progressLabel(session)}</span>
            )}
          </p>
          <label className="flex items-center gap-1 text-xs text-ink/50 shrink-0">
            {session.session_hour}시
            <input
              type="number"
              min={0}
              max={59}
              step={5}
              value={minute}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isInteger(v)) setMinute(Math.min(59, Math.max(0, v)));
              }}
              className="w-14 rounded-lg border border-line px-2 py-1 text-sm text-ink outline-none focus:border-coral"
            />
            분
          </label>
        </div>

        {coaches.length > 1 && (
          <div>
            <label className="block text-sm font-medium mb-1.5">담당 코치</label>
            <select
              value={coachId}
              onChange={(e) => setCoachId(Number(e.target.value))}
              className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
            >
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {session.entry_type === "session" && (
          <div>
            <label className="block text-sm font-medium mb-1.5">수업 형태</label>
            <div className="flex gap-1 rounded-full bg-bone/70 p-1 text-sm">
              {(["1:1", "2:1"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setPtType(t)}
                  className={[
                    "flex-1 rounded-full py-1.5 font-medium transition",
                    ptType === t ? "bg-coral text-white shadow-sm" : "text-ink/60",
                  ].join(" ")}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        {session.entry_type === "session" && session.member_id !== null && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-sm font-medium">예약 내역</p>
              {otherUpcomingSessions !== null && otherUpcomingSessions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedOtherIds((prev) =>
                      prev.size === otherUpcomingSessions.length
                        ? new Set()
                        : new Set(otherUpcomingSessions.map((s) => s.id)),
                    )
                  }
                  className="text-[11px] text-ink/40 hover:text-coral"
                >
                  {selectedOtherIds.size === otherUpcomingSessions.length ? "전체 해제" : "전체 선택"}
                </button>
              )}
            </div>
            <div className="max-h-32 overflow-y-auto space-y-0.5 rounded-lg border border-line/50 px-2.5 py-2">
              {otherUpcomingSessions === null ? (
                <p className="text-[11px] text-ink/40">불러오는 중...</p>
              ) : otherUpcomingSessions.length === 0 ? (
                <p className="text-[11px] text-ink/40">앞으로 예정된 다른 예약이 없어요.</p>
              ) : (
                otherUpcomingSessions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-[11px] text-ink/60">
                    <span className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={selectedOtherIds.has(s.id)}
                        onChange={() => toggleOtherSelected(s.id)}
                        className="accent-coral"
                      />
                      {s.session_date}({weekdayLabelForDateKey(s.session_date)}){" "}
                      {formatHourMinute(s.session_hour, s.session_minute)}
                    </span>
                    <span className="flex items-center gap-2">
                      {progressLabel(s) && <span className="text-ink/40">{progressLabel(s)}</span>}
                      {STATUS_LABEL[s.status]}
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteOther(
                            s.id,
                            `${s.session_date} ${formatHourMinute(s.session_hour, s.session_minute)}`,
                          )
                        }
                        className="text-ink/40 hover:text-coral"
                      >
                        삭제
                      </button>
                    </span>
                  </div>
                ))
              )}
            </div>
            {selectedOtherIds.size > 0 && (
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={handleBulkDeleteOther}
                className="mt-1.5 w-full rounded-lg border border-coral/40 text-coral py-1.5 text-xs font-medium hover:bg-coral/5 transition disabled:opacity-50"
              >
                {bulkDeleting ? "삭제 중..." : `선택 삭제 (${selectedOtherIds.size}건)`}
              </button>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-1.5">메모</label>
          <input
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
          />
        </div>

        {error && <p className="text-sm text-coral">{error}</p>}

        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={submitting}
            onClick={() => patch({ status: session.status === "no_show" ? "reserved" : "no_show" })}
            className={
              session.status === "no_show"
                ? "rounded-full border border-line py-2 text-xs sm:text-sm hover:bg-bone transition disabled:opacity-50"
                : "rounded-full bg-red-400 text-white py-2 text-xs sm:text-sm font-medium hover:bg-red-500 transition disabled:opacity-50"
            }
          >
            {session.status === "no_show" ? "노쇼 취소" : "✕ 노쇼 처리(차감)"}
          </button>
          <button
            disabled={submitting}
            onClick={() => patch({ status: session.status === "cancelled" ? "reserved" : "cancelled" })}
            className="rounded-full border border-line py-2 text-xs sm:text-sm hover:bg-bone transition disabled:opacity-50"
          >
            {session.status === "cancelled" ? "취소 철회" : "취소 (차감 없음)"}
          </button>
        </div>

        {session.entry_type === "session" && session.member_id !== null && (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => router.push(`/admin/members/${session.member_id}/pt-log`)}
              className="rounded-full border border-line py-2.5 text-xs sm:text-sm font-medium hover:border-coral/40 hover:text-coral transition"
            >
              📋 PT 일지
            </button>
            <button
              type="button"
              onClick={() => router.push(`/admin/members?open=${session.member_id}`)}
              className="rounded-full border border-line py-2.5 text-xs sm:text-sm font-medium hover:border-coral/40 hover:text-coral transition"
            >
              👤 회원 정보
            </button>
            <button
              type="button"
              onClick={() => router.push(`/admin/members/${session.member_id}/intake`)}
              className="rounded-full border border-line py-2.5 text-xs sm:text-sm font-medium hover:border-coral/40 hover:text-coral transition"
            >
              📝 문진표
            </button>
          </div>
        )}

        {session.entry_type === "consultation" && session.member_id !== null && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => router.push(`/admin/members/${session.member_id}/intake`)}
              className="rounded-full border border-line py-2.5 text-sm font-medium hover:border-coral/40 hover:text-coral transition"
            >
              📝 초진 문진표
            </button>
            <button
              type="button"
              onClick={() => router.push(`/admin/members/${session.member_id}/assessment/new`)}
              className="rounded-full border border-line py-2.5 text-sm font-medium hover:border-coral/40 hover:text-coral transition"
            >
              🩺 평가지
            </button>
          </div>
        )}

        <MoveSessionSection
          coaches={coaches}
          showMove={showMove}
          onToggle={setShowMove}
          moveDate={moveDate}
          onMoveDateChange={setMoveDate}
          moveHour={moveHour}
          onMoveHourChange={setMoveHour}
          moveCoachId={moveCoachId}
          onMoveCoachIdChange={setMoveCoachId}
          submitting={submitting}
          onMove={() => patch({ date: moveDate, hour: moveHour, coachId: moveCoachId })}
        />

        <div
          className={[
            "grid gap-2 mt-2",
            (session.entry_type === "consultation" || session.entry_type === "trial") &&
            session.member_id !== null
              ? "grid-cols-3"
              : "grid-cols-2",
          ].join(" ")}
        >
          <button
            disabled={submitting}
            onClick={handleDelete}
            className="rounded-full border border-red-200 text-red-500 py-2 text-xs sm:text-sm hover:bg-red-50 transition disabled:opacity-50"
          >
            기록 삭제
          </button>
          <button
            disabled={submitting}
            onClick={() =>
              patch(
                session.entry_type === "session"
                  ? { memo, coachId, ptType, minute }
                  : { memo, coachId, minute },
              )
            }
            className="rounded-full border border-line py-2 text-xs sm:text-sm hover:bg-bone transition disabled:opacity-50"
          >
            메모·담당 저장
          </button>
          {(session.entry_type === "consultation" || session.entry_type === "trial") &&
            session.member_id !== null && (
            <button
              type="button"
              onClick={() => router.push(`/admin/members?open=${session.member_id}`)}
              className="rounded-full border border-coral text-coral py-2 text-xs sm:text-sm font-medium hover:bg-coral/5 transition"
            >
              💳 결제
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

/** 스케줄표에서 하나로 이어 붙여 보여준 연속 시간대(개인 일정·수업 불가)를
    한 번에 수정·삭제하는 모달. 내부적으로는 여러 개의 시간별 행이지만, 이
    화면에서는 하나의 일정처럼 다룬다. */
function EditMergedBlockModal({
  sessions,
  onClose,
  onChanged,
}: {
  sessions: SessionWithMember[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const first = sessions[0];
  const last = sessions[sessions.length - 1];
  const [memo, setMemo] = useState(first.memo);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rangeFrom, setRangeFrom] = useState(first.session_hour);
  const [rangeTo, setRangeTo] = useState(last.session_hour);

  async function handleSave() {
    setSubmitting(true);
    setError(null);
    try {
      const results = await Promise.all(
        sessions.map((s) =>
          fetch(`/api/admin/sessions/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ memo }),
          }),
        ),
      );
      if (results.some((r) => !r.ok)) {
        setError("일부 시간대 저장에 실패했어요.");
        return;
      }
      onChanged();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteRange(from: number, to: number) {
    const target = sessions.filter((s) => s.session_hour >= from && s.session_hour <= to);
    if (target.length === 0) return;
    if (!confirm(`${from}:00~${to + 1}:00을 삭제할까요?`)) return;
    setSubmitting(true);
    try {
      const results = await Promise.all(
        target.map((s) => fetch(`/api/admin/sessions/${s.id}`, { method: "DELETE" })),
      );
      if (results.every((r) => r.ok)) onChanged();
      else setError("일부 시간대 삭제에 실패했어요.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleDone() {
    setSubmitting(true);
    setError(null);
    try {
      const nextStatus = first.status === "done" ? "reserved" : "done";
      const results = await Promise.all(
        sessions.map((s) =>
          fetch(`/api/admin/sessions/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: nextStatus }),
          }),
        ),
      );
      if (results.some((r) => !r.ok)) {
        setError("일부 시간대 처리에 실패했어요.");
        return;
      }
      onChanged();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={`${CATEGORY_LABELS[first.entry_type]} — ${first.session_date} ${first.session_hour}:00~${last.session_hour + 1}:00`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <p className="text-xs text-ink/40">
          연속된 {sessions.length}개 시간대를 하나로 묶어 보여주고 있어요. 여기서 수정·삭제하면
          전체 시간대에 함께 적용돼요.
        </p>
        <div>
          <label className="block text-sm font-medium mb-1.5">
            {first.entry_type === "blocked" ? "사유" : "메모 내용"}
          </label>
          <input
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            className="w-full rounded-lg border border-line px-3.5 py-2.5 outline-none focus:border-coral"
          />
        </div>
        {error && <p className="text-sm text-coral">{error}</p>}
        <button
          disabled={submitting}
          onClick={handleSave}
          className="w-full rounded-full bg-ink text-white py-2.5 text-sm font-medium hover:bg-coral transition disabled:opacity-50"
        >
          저장
        </button>
        {first.entry_type === "memo" && (
          <button
            disabled={submitting}
            onClick={handleToggleDone}
            className="w-full rounded-full border border-line py-2.5 text-sm hover:bg-bone transition disabled:opacity-50"
          >
            {first.status === "done" ? "완료 취소" : "완료 처리"}
          </button>
        )}
        {sessions.length > 1 ? (
          <div className="space-y-2 pt-2 border-t border-line/50">
            <label className="block text-sm font-medium">삭제할 시간대</label>
            <div className="flex items-center gap-2">
              <select
                value={rangeFrom}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setRangeFrom(v);
                  if (v > rangeTo) setRangeTo(v);
                }}
                className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.session_hour}>
                    {s.session_hour}:00
                  </option>
                ))}
              </select>
              <span className="text-ink/40 text-sm">~</span>
              <select
                value={rangeTo}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setRangeTo(v);
                  if (v < rangeFrom) setRangeFrom(v);
                }}
                className="rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-coral"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.session_hour}>
                    {s.session_hour + 1}:00
                  </option>
                ))}
              </select>
            </div>
            <button
              disabled={submitting}
              onClick={() => handleDeleteRange(rangeFrom, rangeTo)}
              className="w-full text-sm text-red-500 hover:underline"
            >
              {rangeFrom === first.session_hour && rangeTo === last.session_hour
                ? "전체 시간대 삭제"
                : "선택한 시간대만 삭제"}
            </button>
          </div>
        ) : (
          <button
            disabled={submitting}
            onClick={() => handleDeleteRange(first.session_hour, last.session_hour)}
            className="w-full text-sm text-red-500 hover:underline"
          >
            삭제
          </button>
        )}
      </div>
    </ModalShell>
  );
}

/** 스케줄표 헤더의 "당직 OOO" 표시를 눌렀을 때 뜨는, 그 토요일·공휴일의
    당직자를 바꾸는 모달(설정 페이지의 당직 캘린더에서도 같은 방식으로
    배정할 수 있다). */
function DutyEditModal({
  date,
  dateLabel,
  coaches,
  resolved,
  hasOverride,
  onClose,
  onAssign,
}: {
  date: string;
  dateLabel: string;
  coaches: CoachRow[];
  resolved: { coachId: number | null; coachName: string | null } | null;
  hasOverride: boolean;
  onClose: () => void;
  onAssign: (date: string, coachId: number | null | undefined) => void;
}) {
  const currentCoachId = resolved?.coachId ?? null;
  return (
    <ModalShell title={`${dateLabel} 당직자`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-ink/50">당직 코치는 9~15시로 근무해요.</p>
        <div className="space-y-2">
          {coaches.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onAssign(date, c.id)}
              className={[
                "w-full rounded-lg border px-3.5 py-2.5 text-left text-sm transition",
                currentCoachId === c.id
                  ? "bg-ink text-white border-ink"
                  : "border-line hover:bg-bone",
              ].join(" ")}
            >
              {c.name}
            </button>
          ))}
          {coaches.length === 0 && (
            <p className="text-sm text-ink/40 py-2">재직 중인 코치가 없어요.</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onAssign(date, null)}
          className={[
            "w-full rounded-lg border px-3.5 py-2.5 text-left text-sm transition",
            resolved !== null && currentCoachId === null
              ? "bg-ink text-white border-ink"
              : "border-line hover:bg-bone",
          ].join(" ")}
        >
          이 날은 당직 없음
        </button>
        {hasOverride && (
          <button
            type="button"
            onClick={() => onAssign(date, undefined)}
            className="w-full rounded-full border border-line py-2.5 text-sm text-red-500 hover:bg-red-50 transition"
          >
            당직 지정 취소
          </button>
        )}
      </div>
    </ModalShell>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-ink/40 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <p className="font-display text-lg">{title}</p>
          <button onClick={onClose} className="text-ink/40 hover:text-ink text-xl leading-none">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
