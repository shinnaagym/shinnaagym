"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  daysInMonth,
  expandEvents,
  formatLongDate,
  formatTime,
  lunarLabel,
  lunarToSolar,
  todayKST,
  toLunar,
  weekday,
} from "@/lib/wedding/dates";
import { habitActiveOn, habitStreak } from "@/lib/wedding/habits";
import { holidaysIn } from "@/lib/wedding/holidays";
import { calendarMarks } from "@/lib/wedding/marks";
import { MonthWheelSheet } from "../month-wheel";
import {
  EVENT_COLORS,
  REPEAT_LABELS,
  type RepeatRule,
  type WeddingDday,
  type WeddingEvent,
  type WeddingHabit,
  type WeddingMember,
  type WeddingTodo,
} from "@/lib/wedding/types";
import {
  CardButton,
  DeleteButton,
  Linkify,
  ErrorText,
  Fab,
  Label,
  OwnerChips,
  PrimaryButton,
  Row,
  Sheet,
  Toggle,
  api,
  inputCls,
  ownerColor,
  ownerLabel,
  useMutate,
} from "../ui";
import {
  AddMenu,
  CheckSquare,
  HabitRow,
  HabitSheet,
  TodoRow,
  TodoSheet,
  WeekStrip,
  todoColor,
  type HabitDraft,
  type TodoDraft,
} from "./tasks";

export type CalendarMode = "calendar" | "todo" | "habit";

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  events: WeddingEvent[];
  ddays: WeddingDday[];
  todos: WeddingTodo[];
  habits: WeddingHabit[];
  trips: { title: string; startDate: string; endDate: string }[];
  weddingDate: string | null;
  startDate: string | null;
  today: string;
  month: string;
  initialDay: string | null;
  initialMode: CalendarMode;
}

type Draft = Omit<WeddingEvent, "id"> & { id?: number; duplicate: boolean };

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

function plusHour(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${String(Math.min(23, h + 1)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function CalendarView({
  me,
  members,
  events,
  ddays,
  todos,
  habits,
  trips,
  weddingDate,
  startDate,
  today,
  month,
  initialDay,
  initialMode,
}: Props) {
  const [selected, setSelected] = useState(initialDay ?? (today.startsWith(month) ? today : `${month}-01`));
  const [mode, setModeState] = useState<CalendarMode>(initialMode);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [todoDraft, setTodoDraft] = useState<TodoDraft | null>(null);
  const [habitDraft, setHabitDraft] = useState<HabitDraft | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | number | null>("all");
  const { busy, error, setError, run } = useMutate();
  const router = useRouter();

  // 체크는 누르는 즉시 화면에 반영하고(낙관적 업데이트) 서버 저장은 뒤에서 한다.
  const [todoDone, setTodoDone] = useState<Record<number, boolean>>({});
  const [habitDone, setHabitDone] = useState<Record<string, boolean>>({});
  const isTodoDone = (t: WeddingTodo) => todoDone[t.id] ?? t.done;
  const isHabitDone = (h: WeddingHabit, k: string) => habitDone[`${h.id}:${k}`] ?? h.checks.includes(k);

  const [picker, setPicker] = useState(false);
  const q = (m: string, extra = "") => `/wedding/calendar?m=${m}${mode === "calendar" ? "" : `&v=${mode}`}${extra}`;
  function setMode(v: CalendarMode) {
    setModeState(v);
    // 새로고침·홈 화면 앱 재실행 때도 보던 화면이 유지되도록 주소만 바꾼다(다시 불러오지 않음).
    window.history.replaceState(null, "", `/wedding/calendar?m=${month}${v === "calendar" ? "" : `&v=${v}`}`);
  }

  async function toggleTodo(t: WeddingTodo) {
    const next = !isTodoDone(t);
    setTodoDone((s) => ({ ...s, [t.id]: next }));
    try {
      await api("POST", "/api/wedding/check", { kind: "todo", id: t.id, done: next });
      router.refresh();
    } catch {
      setTodoDone((s) => ({ ...s, [t.id]: !next }));
    }
  }

  async function toggleHabit(h: WeddingHabit, k: string) {
    const next = !isHabitDone(h, k);
    const key = `${h.id}:${k}`;
    setHabitDone((s) => ({ ...s, [key]: next }));
    try {
      await api("POST", "/api/wedding/check", { kind: "habit", id: h.id, date: k, done: next });
      router.refresh();
    } catch {
      setHabitDone((s) => ({ ...s, [key]: !next }));
    }
  }

  /** 주간 띠에서 한 주 넘기기 — 이 달 범위를 벗어나면 그 달을 새로 불러온다. */
  function shiftWeek(dir: -1 | 1) {
    const k = addDays(selected, dir * 7);
    if (k.startsWith(month)) setSelected(k);
    else router.push(`/wedding/calendar?d=${k}&v=${mode}`, { scroll: false });
  }

  // 달력을 옆으로 밀면(스와이프) 이전 달/다음 달로 넘어간다. 손가락을 따라 살짝 움직여 보여준다.
  const touch = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const [drag, setDrag] = useState(0);
  const [leaving, setLeaving] = useState(0);
  const [dragging, setDragging] = useState(false);
  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, horizontal: null };
  }
  function onTouchMove(e: React.TouchEvent) {
    const st = touch.current;
    if (!st) return;
    const dx = e.touches[0].clientX - st.x;
    const dy = e.touches[0].clientY - st.y;
    // 처음 움직인 방향으로 가로/세로를 정한다(세로 스크롤은 그대로).
    if (st.horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) st.horizontal = Math.abs(dx) > Math.abs(dy);
    if (st.horizontal) {
      setDragging(true);
      setDrag(dx);
    }
  }
  function onTouchEnd() {
    const st = touch.current;
    touch.current = null;
    setDragging(false);
    if (!st?.horizontal) return;
    if (Math.abs(drag) > 60) {
      const dir = drag < 0 ? 1 : -1;
      setLeaving(-dir);
      router.push(q(addMonths(month, dir)), { scroll: false });
    } else {
      setDrag(0);
    }
  }

  const first = `${month}-01`;
  const gridStart = addDays(first, -weekday(first));
  const cellCount = Math.ceil((weekday(first) + daysInMonth(month)) / 7) * 7;
  const gridEnd = addDays(gridStart, cellCount - 1);

  const visible = useMemo(
    () => (filter === "all" ? events : events.filter((e) => e.ownerId === filter)),
    [events, filter],
  );
  const visibleTodos = useMemo(
    () => (filter === "all" ? todos : todos.filter((t) => t.ownerId === filter)),
    [todos, filter],
  );
  const visibleHabits = useMemo(
    () => (filter === "all" ? habits : habits.filter((h) => h.ownerId === filter)),
    [habits, filter],
  );
  const todosOn = (k: string) => visibleTodos.filter((t) => t.date === k);
  const habitsOn = (k: string) => visibleHabits.filter((h) => habitActiveOn(h, k));
  const occurrences = useMemo(() => expandEvents(visible, gridStart, gridEnd), [visible, gridStart, gridEnd]);

  // 법정공휴일(대체공휴일 포함)은 빨간 숫자 + 이름.
  const holidays = useMemo(() => holidaysIn(gridStart, gridEnd), [gridStart, gridEnd]);
  // 기념일(디데이)과 결혼식도 달력에 함께 표시한다.
  const marks = useMemo(
    () => calendarMarks({ weddingDate, startDate, ddays, trips }, gridStart, gridEnd),
    [ddays, trips, weddingDate, startDate, gridStart, gridEnd],
  );

  const dayItems = occurrences.filter((o) => o.start <= selected && o.end >= selected);
  const dayTodos = todosOn(selected);
  const dayHabits = habitsOn(selected);

  function openTodo(date: string) {
    setError("");
    setTodoDraft({ title: "", ownerId: me.id, date, done: false, color: null, memo: "", firstDate: null, secret: false });
  }
  function openHabit(date: string) {
    setError("");
    setHabitDraft({ title: "", ownerId: me.id, weekdays: "0123456", startDate: date, endDate: null, color: null });
  }
  function openAdd() {
    // 할일·습관 화면에서는 바로 그 종류를 만든다.
    if (mode === "todo") openTodo(selected);
    else if (mode === "habit") openHabit(selected);
    else setMenuOpen(true);
  }

  async function saveTodo() {
    if (!todoDraft) return;
    const body = { ...todoDraft, done: todoDraft.id ? (todoDone[todoDraft.id] ?? todoDraft.done) : false };
    if (await run(() => api(todoDraft.id ? "PUT" : "POST", "/api/wedding/todos", body))) setTodoDraft(null);
  }
  async function saveHabit() {
    if (!habitDraft) return;
    if (await run(() => api(habitDraft.id ? "PUT" : "POST", "/api/wedding/habits", habitDraft))) setHabitDraft(null);
  }

  const todoList = (list: WeddingTodo[]) => (
    <ul>
      {list.map((t) => (
        <TodoRow
          key={t.id}
          todo={t}
          done={isTodoDone(t)}
          members={members}
          meId={me.id}
          onToggle={() => toggleTodo(t)}
          onOpen={() => {
            setError("");
            setTodoDraft({ ...t, done: isTodoDone(t) });
          }}
        />
      ))}
    </ul>
  );
  const habitList = (list: WeddingHabit[]) => (
    <ul>
      {list.map((h) => {
        // 방금 누른 체크(아직 서버 반영 전)까지 합쳐서 연속 일수를 센다.
        const checks = new Set(h.checks);
        for (const [key, on] of Object.entries(habitDone)) {
          if (!key.startsWith(`${h.id}:`)) continue;
          const k = key.slice(key.indexOf(":") + 1);
          if (on) checks.add(k);
          else checks.delete(k);
        }
        const withLocal = { ...h, checks: [...checks] };
        return (
          <HabitRow
            key={h.id}
            habit={h}
            done={isHabitDone(h, selected)}
            streak={habitStreak(withLocal, selected > today ? today : selected, addDays)}
            members={members}
            meId={me.id}
            onToggle={() => toggleHabit(h, selected)}
            onOpen={() => {
              setError("");
              setHabitDraft({ id: h.id, title: h.title, ownerId: h.ownerId, weekdays: h.weekdays, startDate: h.startDate, endDate: h.endDate, color: h.color });
            }}
          />
        );
      })}
    </ul>
  );

  function openNew(date: string) {
    setError("");
    setDraft({
      title: "",
      ownerId: me.id,
      allDay: false,
      startDate: date,
      startTime: "10:00",
      endDate: date,
      endTime: "11:00",
      repeat: "none",
      lunar: false,
      color: null,
      memo: "",
      duplicate: false,
    });
  }

  async function save() {
    if (!draft) return;
    const { duplicate, ...body } = draft;
    const ok = await run(async () => {
      if (draft.id) await api("PUT", "/api/wedding/events", body);
      else await api("POST", "/api/wedding/events", body);
      // "같은 일정 만들기": 저장한 일정을 다른 사람에게도 똑같이 하나 더 만든다.
      // '우리' 일정은 이미 둘이 함께 보는 일정이라 복사하지 않는다.
      if (duplicate && !draft.id && draft.ownerId !== null) {
        const others = members.filter((m) => m.id !== draft.ownerId).map((m) => m.id);
        for (const ownerId of others) await api("POST", "/api/wedding/events", { ...body, ownerId });
      }
    });
    if (ok) setDraft(null);
  }

  return (
    <>
      <MonthWheelSheet
        open={picker}
        month={month}
        today={today}
        onClose={() => setPicker(false)}
        onPick={(m) => {
          setPicker(false);
          if (m !== month) router.push(q(m), { scroll: false });
        }}
      />
      <header className="flex items-center justify-between px-5 pb-2 pt-7">
        <div className="flex items-center gap-1">
          <Link href={q(addMonths(month, -1))} className="px-2 text-2xl text-[#bbb]" aria-label="이전 달">
            ‹
          </Link>
          <h1>
            <button
              type="button"
              onClick={() => setPicker(true)}
              className="flex items-center gap-1 text-[24px] font-bold tracking-tight"
              aria-label="년·월 선택"
            >
              {Number(month.slice(0, 4))}년 {Number(month.slice(5))}월
              <span className="text-[14px] text-[#bbb]">▾</span>
            </button>
          </h1>
          <Link href={q(addMonths(month, 1))} className="px-2 text-2xl text-[#bbb]" aria-label="다음 달">
            ›
          </Link>
        </div>
        {!today.startsWith(month) && (
          <Link
            href={`/wedding/calendar${mode === "calendar" ? "" : `?v=${mode}`}`}
            className="rounded-full bg-[#f3f4f6] px-3 py-1.5 text-[13px] font-medium"
          >
            오늘
          </Link>
        )}
        {today.startsWith(month) && selected !== today && mode !== "calendar" && (
          <button
            type="button"
            onClick={() => setSelected(today)}
            className="rounded-full bg-[#f3f4f6] px-3 py-1.5 text-[13px] font-medium"
          >
            오늘
          </button>
        )}
      </header>

      <div className="mx-5 mb-2 grid grid-cols-3 rounded-2xl bg-[#f3f4f6] p-1" role="tablist">
        {(
          [
            ["calendar", "📅 캘린더"],
            ["todo", "☑️ 할일"],
            ["habit", "◎ 습관"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={mode === k}
            onClick={() => setMode(k)}
            className={`rounded-xl py-2 text-[14px] font-semibold transition ${
              mode === k ? "bg-white text-[#222] shadow-sm" : "text-[#9a9ea6]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto px-5 pb-2 pt-1">
        {[
          { key: "all" as const, label: "전체", color: "#555" },
          ...members.map((m) => ({ key: m.id, label: m.id === me.id ? "나" : m.name, color: m.color })),
          { key: null, label: "우리", color: "#ffb547" },
        ].map((f) => (
          <button
            key={String(f.key)}
            type="button"
            onClick={() => setFilter(f.key)}
            className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium"
            style={filter === f.key ? { background: f.color, color: "white" } : { background: "#f3f4f6", color: "#666" }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 습관 화면만 주간 띠, 캘린더·할일 화면은 달력(할일 화면은 할일만 표시) */}
      {mode === "habit" ? (
        <WeekStrip
          selected={selected}
          today={today}
          onSelect={setSelected}
          onShift={shiftWeek}
          hasDot={(k) => habitsOn(k).some((h) => !isHabitDone(h, k))}
        />
      ) : (
      <div
        className="touch-pan-y overflow-hidden px-3"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => {
          touch.current = null;
          setDragging(false);
          setDrag(0);
        }}
      >
        <div className="grid grid-cols-7 pb-1 text-center text-[12px] text-[#999]">
          {WEEK.map((w, i) => (
            <div key={w} className={i === 0 ? "text-[#e2553f]" : i === 6 ? "text-[#3a8ee6]" : ""}>
              {w}
            </div>
          ))}
        </div>
        <div
          className="grid grid-cols-7"
          style={{
            transform: `translateX(${leaving ? leaving * 40 : drag * 0.6}px)`,
            opacity: leaving ? 0.3 : 1 - Math.min(Math.abs(drag) / 600, 0.4),
            transition: dragging ? "none" : "transform 0.2s ease, opacity 0.2s ease",
          }}
        >
          {Array.from({ length: cellCount }, (_, i) => {
            const key = addDays(gridStart, i);
            const inMonth = key.startsWith(month);
            // 캘린더 화면: 일정·기념일·습관 현황만(할일은 칸에 안 보임).
            // 할일 화면: 할일만.
            const todoMode = mode === "todo";
            const items = todoMode ? [] : occurrences.filter((o) => o.start <= key && o.end >= key);
            const cellTodos = todoMode ? todosOn(key) : [];
            // 습관은 오늘까지만 달성 현황(◎ 2/3)을 보여준다(앞으로의 날은 비워둔다).
            const cellHabits = !todoMode && key <= today ? habitsOn(key) : [];
            const habitDoneCount = cellHabits.filter((h) => isHabitDone(h, key)).length;
            const mark = todoMode ? undefined : marks.get(key);
            // 칸에 들어가는 줄 수(약 4줄)를 일정 → 할일 → 습관 순서로 나눠 쓴다.
            const holiday = holidays.get(key);
            const rows = 4 - (mark ? 1 : 0) - (holiday ? 1 : 0) - (cellHabits.length ? 1 : 0);
            const shownEvents = items.slice(0, rows);
            const shownTodos = cellTodos.slice(0, Math.max(0, rows - shownEvents.length));
            const hidden = items.length + cellTodos.length - shownEvents.length - shownTodos.length;
            const isSel = key === selected;
            const isToday = key === today;
            const dow = i % 7;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelected(key)}
                onDoubleClick={() => openNew(key)}
                className={`flex h-[5.2rem] flex-col items-stretch overflow-hidden rounded-xl px-0.5 pt-1 text-left transition ${
                  isSel ? "bg-[#fff4e0]" : ""
                } ${inMonth ? "" : "opacity-35"}`}
              >
                <span className="flex items-center justify-center gap-px">
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] ${
                      isToday ? "bg-[#ff9f1c] font-bold text-white" : dow === 0 || holiday ? "text-[#e2553f]" : dow === 6 ? "text-[#3a8ee6]" : ""
                    }`}
                  >
                    {Number(key.slice(8))}
                  </span>
                  {/* 음력: 서버와 휴대폰의 음력 계산 결과가 드물게 다를 수 있어 경고를 끈다 */}
                  <span suppressHydrationWarning className="min-w-0 truncate text-[9px] tracking-tighter text-[#b5b5b5]">
                    {lunarLabel(key)}
                  </span>
                </span>
                {holiday && <span className="truncate px-0.5 text-[10px] leading-4 text-[#e2553f]">{holiday}</span>}
                {mark && <span className="truncate px-0.5 text-[10px] leading-4 text-[#ff9f1c]">{mark[0]}</span>}
                {shownEvents.map((o) => (
                  <span
                    key={`${o.event.id}-${o.start}`}
                    className={`mt-0.5 rounded px-1 text-[10px] text-white ${
                      // 그날 일정이 하나뿐이면 이름이 다 보이도록 줄바꿈(칸 높이만큼)
                      items.length === 1 && cellTodos.length === 0 && cellHabits.length === 0
                        ? `break-all py-px leading-[13px] ${mark && holiday ? "line-clamp-2" : mark || holiday ? "line-clamp-3" : "line-clamp-4"}`
                        : "truncate leading-4"
                    }`}
                    style={{ background: o.event.color ?? ownerColor(o.event.ownerId, members) }}
                  >
                    {o.event.title}
                  </span>
                ))}
                {shownTodos.map((t) => {
                  const done = isTodoDone(t);
                  return (
                    <span
                      key={`t${t.id}`}
                      className={`mt-0.5 flex items-center gap-0.5 truncate text-[11px] leading-4 ${done ? "line-through opacity-50" : ""}`}
                      style={{ color: todoColor(t, members) }}
                    >
                      <CheckSquare done={done} color={todoColor(t, members)} size={10} />
                      <span className="truncate">{t.title}</span>
                    </span>
                  );
                })}
                {hidden > 0 && <span className="text-center text-[10px] leading-3 text-[#999]">+{hidden}</span>}
                {cellHabits.length > 0 && (
                  <span
                    className={`mt-0.5 flex items-center justify-center gap-0.5 text-[9px] leading-3 ${
                      habitDoneCount === cellHabits.length ? "font-semibold text-[#4cb87a]" : "text-[#aaa]"
                    }`}
                  >
                    ◎ {habitDoneCount}/{cellHabits.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      )}

      <section className="px-5 pb-32 pt-4">
        <div className="mb-3 flex items-center justify-between border-b border-[#eee] pb-2.5">
          <h2 className="text-[17px] font-bold">
            {formatLongDate(selected)}
            {holidays.get(selected) && <span className="ml-1 text-[#e2553f]">· {holidays.get(selected)}</span>}
            {selected === today && <span className="ml-1 text-[#ff9f1c]">· 오늘</span>}
          </h2>
          <button type="button" onClick={openAdd} className="text-[14px] font-semibold text-[#ff9f1c]">
            + {mode === "todo" ? "할일" : mode === "habit" ? "습관" : "추가"}
          </button>
        </div>

        {mode === "todo" &&
          (dayTodos.length === 0 ? (
            <button
              type="button"
              onClick={() => openTodo(selected)}
              className="w-full rounded-2xl bg-[#f6f7f9] px-4 py-6 text-center text-[14px] text-[#999]"
            >
              할일이 없어요 · 눌러서 추가
            </button>
          ) : (
            todoList(dayTodos)
          ))}

        {mode === "habit" &&
          (dayHabits.length === 0 ? (
            <button
              type="button"
              onClick={() => openHabit(selected)}
              className="w-full rounded-2xl bg-[#f6f7f9] px-4 py-6 text-center text-[14px] text-[#999]"
            >
              이날 할 습관이 없어요 · 눌러서 만들기
            </button>
          ) : (
            <>
              <p className="mb-1 px-1 text-[13px] text-[#999]">
                {dayHabits.filter((h) => isHabitDone(h, selected)).length}/{dayHabits.length} 완료
              </p>
              {habitList(dayHabits)}
            </>
          ))}

        {mode === "calendar" && (
        <>
        {marks.get(selected)?.map((m) => (
          <div key={m} className="mb-2 rounded-2xl bg-[#fff1dc] px-4 py-3 text-[15px] font-medium text-[#b86e0c]">
            {m}
          </div>
        ))}
        {dayItems.length === 0 && !marks.get(selected) ? (
          dayTodos.length === 0 && dayHabits.length === 0 && (
            <p className="rounded-2xl bg-[#f6f7f9] px-4 py-6 text-center text-[14px] text-[#999]">일정이 없어요</p>
          )
        ) : (
          <ul className="space-y-2">
            {dayItems.map((o) => (
              <li key={`${o.event.id}-${o.start}`}>
                <CardButton
                  onClick={() => {
                    setError("");
                    setDraft({ ...o.event, duplicate: false });
                  }}
                  className="flex w-full items-start gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left"
                >
                  <span
                    className="min-h-10 w-1.5 shrink-0 self-stretch rounded-full"
                    style={{ background: o.event.color ?? ownerColor(o.event.ownerId, members) }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-medium">{o.event.title}</div>
                    <div className="text-[13px] text-[#888]">
                      {o.event.allDay
                        ? "하루종일"
                        : `${formatTime(o.event.startTime!)} ~ ${formatTime(o.event.endTime!)}`}
                      {o.event.lunar && ` · 🌙 음력 ${lunarLabel(o.event.startDate).replace(".", "월 ")}일`}
                      {o.event.repeat !== "none" && ` · ${REPEAT_LABELS[o.event.repeat]}`}
                    </div>
                    {o.event.memo && (
                      <p className="mt-1.5 whitespace-pre-wrap break-words border-t border-[#e8e9ec] pt-1.5 text-[13px] leading-relaxed text-[#666]">
                        <Linkify text={o.event.memo} />
                      </p>
                    )}
                  </div>
                  <span
                    className="mt-1.5 shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold text-white"
                    style={{ background: ownerColor(o.event.ownerId, members) }}
                  >
                    {ownerLabel(o.event.ownerId, members, me.id)}
                  </span>
                </CardButton>
              </li>
            ))}
          </ul>
        )}
        {dayTodos.length > 0 && (
          <div className="mt-5">
            <h3 className="mb-0.5 px-1 text-[14px] font-semibold text-[#888]">☑️ 할일</h3>
            {todoList(dayTodos)}
          </div>
        )}
        {dayHabits.length > 0 && (
          <div className="mt-5">
            <h3 className="mb-0.5 px-1 text-[14px] font-semibold text-[#888]">
              ◎ 습관 · {dayHabits.filter((h) => isHabitDone(h, selected)).length}/{dayHabits.length}
            </h3>
            {habitList(dayHabits)}
          </div>
        )}
        </>
        )}
      </section>

      <Fab label="추가" onClick={openAdd} />

      <AddMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onPick={(k) => {
          setMenuOpen(false);
          if (k === "event") openNew(selected);
          else if (k === "todo") openTodo(selected);
          else openHabit(selected);
        }}
      />

      <TodoSheet
        draft={todoDraft}
        setDraft={setTodoDraft}
        members={members}
        meId={me.id}
        busy={busy}
        error={error}
        onSave={saveTodo}
        onDelete={async () => {
          if (todoDraft?.id && (await run(() => api("DELETE", `/api/wedding/todos?id=${todoDraft.id}`)))) setTodoDraft(null);
        }}
      />

      <HabitSheet
        draft={habitDraft}
        setDraft={setHabitDraft}
        members={members}
        meId={me.id}
        busy={busy}
        error={error}
        onSave={saveHabit}
        onDelete={async () => {
          if (habitDraft?.id && (await run(() => api("DELETE", `/api/wedding/habits?id=${habitDraft.id}`)))) setHabitDraft(null);
        }}
      />

      <Sheet open={!!draft} title={draft?.id ? "일정 수정하기" : "일정 생성하기"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Label>제목</Label>
            <input
              className={inputCls}
              placeholder="제목을 입력해주세요"
              value={draft.title}
              maxLength={100}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
            <div className="mt-4">
              <OwnerChips value={draft.ownerId} onChange={(v) => setDraft({ ...draft, ownerId: v })} members={members} meId={me.id} />
            </div>

            <div className="mt-6 divide-y divide-transparent">
              <Row icon="🕘" label="하루종일">
                <Toggle label="하루종일" checked={draft.allDay} onChange={(v) => setDraft({ ...draft, allDay: v })} />
              </Row>
              <Row icon="🌙" label="음력">
                <Toggle
                  label="음력"
                  checked={draft.lunar}
                  onChange={(v) =>
                    // 음력 일정은 하루짜리로, 생일처럼 매년 반복을 기본으로 둔다.
                    setDraft({ ...draft, lunar: v, endDate: v ? draft.startDate : draft.endDate, repeat: v ? "yearly" : draft.repeat })
                  }
                />
              </Row>
              {draft.lunar && (
                <LunarDateInput value={draft.startDate} onChange={(v) => setDraft({ ...draft, startDate: v, endDate: v })} />
              )}
              {(draft.lunar && draft.allDay ? [] : (["start", "end"] as const)).map((k) => (
                <div key={k} className="flex items-center gap-2 py-1.5">
                  <span className="w-11 shrink-0 whitespace-nowrap pl-1 text-[16px]">{k === "start" ? "시작" : "종료"}</span>
                  {draft.lunar ? (
                    <span className="flex-1" />
                  ) : (
                    <input
                      type="date"
                      aria-label={k === "start" ? "시작 날짜" : "종료 날짜"}
                      className="min-w-0 flex-1 rounded-xl bg-[#f1f2f4] px-3 py-3 text-[15px]"
                      value={k === "start" ? draft.startDate : draft.endDate}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (!v) return;
                        if (k === "start") {
                          setDraft({ ...draft, startDate: v, endDate: draft.endDate < v ? v : draft.endDate });
                        } else setDraft({ ...draft, endDate: v });
                      }}
                    />
                  )}
                  {!draft.allDay && (
                    <input
                      type="time"
                      aria-label={k === "start" ? "시작 시간" : "종료 시간"}
                      className="w-[7.5rem] shrink-0 rounded-xl bg-[#f1f2f4] px-3 py-3 text-[15px]"
                      value={(k === "start" ? draft.startTime : draft.endTime) ?? ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (k === "start") {
                          const end =
                            draft.startDate === draft.endDate && (draft.endTime ?? "") <= v ? plusHour(v) : draft.endTime;
                          setDraft({ ...draft, startTime: v, endTime: end });
                        } else setDraft({ ...draft, endTime: v });
                      }}
                    />
                  )}
                </div>
              ))}

              <div className="pt-4">
                <Row icon="🔁" label="일정 반복">
                  <select
                    className="rounded-xl bg-transparent py-2 text-right text-[16px] text-[#999] outline-none"
                    value={draft.repeat}
                    onChange={(e) => setDraft({ ...draft, repeat: e.target.value as RepeatRule })}
                  >
                    {Object.entries(REPEAT_LABELS)
                      .filter(([k]) => !draft.lunar || k === "none" || k === "yearly")
                      .map(([k, v]) => (
                        <option key={k} value={k}>
                          {k === "yearly" && draft.lunar ? "매년 (음력)" : v}
                        </option>
                      ))}
                  </select>
                </Row>
              </div>
              <Row icon="🎨" label="색상">
                <div className="flex flex-wrap justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, color: null })}
                    className={`h-7 rounded-full bg-[#f1f2f4] px-2 text-[12px] text-[#888] ${draft.color === null ? "ring-2 ring-[#333]" : ""}`}
                  >
                    없음
                  </button>
                  {EVENT_COLORS.slice(0, 5).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`색 ${c}`}
                      onClick={() => setDraft({ ...draft, color: c })}
                      className={`h-7 w-7 rounded-full ${draft.color === c ? "ring-2 ring-offset-2 ring-[#333]" : ""}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </Row>
              {!draft.id && members.length > 1 && draft.ownerId !== null && (
                <Row icon="👯" label="같은 일정 만들기">
                  <Toggle
                    label="같은 일정 만들기"
                    checked={draft.duplicate}
                    onChange={(v) => setDraft({ ...draft, duplicate: v })}
                  />
                </Row>
              )}
            </div>
            {draft.duplicate && draft.ownerId !== null && (
              <p className="-mt-1 pl-9 text-[13px] text-[#999]">선택한 사람 말고 다른 사람 캘린더에도 똑같이 만들어요.</p>
            )}
            <Label>메모</Label>
            <textarea
              className={`${inputCls} min-h-20 resize-none`}
              placeholder="장소, 준비물 등"
              value={draft.memo}
              maxLength={1000}
              onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
            />

            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !draft.title.trim()} onClick={save}>
                {draft.id ? "일정을 수정할게요" : "일정을 생성할게요"}
              </PrimaryButton>
              {draft.id && (
                <DeleteButton
                  busy={busy}
                  onClick={async () => {
                    if (await run(() => api("DELETE", `/api/wedding/events?id=${draft.id}`))) setDraft(null);
                  }}
                />
              )}
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

/** 음력 년·월·일을 고르면 그 날의 양력 날짜(value)로 바꿔준다. */
function LunarDateInput({ value, onChange }: { value: string; onChange: (solar: string) => void }) {
  const l = toLunar(value) ?? { year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)), day: Number(value.slice(8)), leap: false };
  const [err, setErr] = useState("");
  function pick(year: number, month: number, day: number) {
    const solar = lunarToSolar(year, month, day);
    if (!solar) return setErr("이 휴대폰에서는 음력 계산을 할 수 없어요.");
    setErr("");
    onChange(solar);
  }
  const sel = "min-w-0 flex-1 rounded-xl bg-[#f1f2f4] px-2 py-3 text-center text-[15px]";
  const nowYear = Number(todayKST().slice(0, 4));
  return (
    <div className="py-1.5">
      <div className="flex items-center gap-2">
        <span className="w-11 shrink-0 whitespace-nowrap pl-1 text-[16px]">날짜</span>
        <select aria-label="음력 년" className={sel} value={l.year} onChange={(e) => pick(Number(e.target.value), l.month, l.day)}>
          {Array.from({ length: 131 }, (_, i) => nowYear - 100 + i).map((y) => (
            <option key={y} value={y}>
              {y}년
            </option>
          ))}
        </select>
        <select aria-label="음력 월" className={sel} value={l.month} onChange={(e) => pick(l.year, Number(e.target.value), l.day)}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>
              {m}월
            </option>
          ))}
        </select>
        <select aria-label="음력 일" className={sel} value={l.day} onChange={(e) => pick(l.year, l.month, Number(e.target.value))}>
          {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {d}일
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1.5 pl-[3.25rem] text-[13px] text-[#999]">
        {l.leap && "윤달 · "}양력으로 {Number(value.slice(0, 4))}년 {Number(value.slice(5, 7))}월 {Number(value.slice(8))}일
      </p>
      {err && <p className="mt-1 pl-[3.25rem] text-[13px] text-[#e2553f]">{err}</p>}
    </div>
  );
}
