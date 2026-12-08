"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  addDays,
  anniversaries,
  addMonths,
  daysInMonth,
  expandEvents,
  formatLongDate,
  formatTime,
  nextYearlyOccurrence,
  weekday,
} from "@/lib/wedding/dates";
import {
  EVENT_COLORS,
  REPEAT_LABELS,
  type RepeatRule,
  type WeddingDday,
  type WeddingEvent,
  type WeddingMember,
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

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  events: WeddingEvent[];
  ddays: WeddingDday[];
  trips: { title: string; startDate: string; endDate: string }[];
  weddingDate: string | null;
  startDate: string | null;
  today: string;
  month: string;
}

type Draft = Omit<WeddingEvent, "id"> & { id?: number; duplicate: boolean };

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

function plusHour(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${String(Math.min(23, h + 1)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function CalendarView({ me, members, events, ddays, trips, weddingDate, startDate, today, month }: Props) {
  const [selected, setSelected] = useState(today.startsWith(month) ? today : `${month}-01`);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<"all" | number | null>("all");
  const { busy, error, setError, run } = useMutate();
  const router = useRouter();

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
      router.push(`/wedding/calendar?m=${addMonths(month, dir)}`, { scroll: false });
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
  const occurrences = useMemo(() => expandEvents(visible, gridStart, gridEnd), [visible, gridStart, gridEnd]);

  // 기념일(디데이)과 결혼식도 달력에 함께 표시한다.
  const marks = useMemo(() => {
    const map = new Map<string, string[]>();
    const add = (k: string, label: string) => map.set(k, [...(map.get(k) ?? []), label]);
    if (weddingDate) add(weddingDate, "💒 결혼식");
    if (startDate) for (const a of anniversaries(startDate, gridStart, gridEnd)) add(a.date, `${a.emoji} ${a.title}`);
    for (const d of ddays) {
      const k = d.yearly ? nextYearlyOccurrence(d.date, gridStart) : d.date;
      if (k >= gridStart && k <= gridEnd) add(k, `${d.emoji} ${d.title}`);
    }
    // 여행 기간(여행 탭)도 매일 표시
    for (const t of trips) {
      for (let k = t.startDate > gridStart ? t.startDate : gridStart; k <= t.endDate && k <= gridEnd; k = addDays(k, 1)) {
        add(k, `✈️ ${t.title}`);
      }
    }
    return map;
  }, [ddays, trips, weddingDate, startDate, gridStart, gridEnd]);

  const dayItems = occurrences.filter((o) => o.start <= selected && o.end >= selected);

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
      <header className="flex items-center justify-between px-5 pb-2 pt-7">
        <div className="flex items-center gap-1">
          <Link href={`/wedding/calendar?m=${addMonths(month, -1)}`} className="px-2 text-2xl text-[#bbb]" aria-label="이전 달">
            ‹
          </Link>
          <h1 className="text-[24px] font-bold tracking-tight">
            {Number(month.slice(0, 4))}년 {Number(month.slice(5))}월
          </h1>
          <Link href={`/wedding/calendar?m=${addMonths(month, 1)}`} className="px-2 text-2xl text-[#bbb]" aria-label="다음 달">
            ›
          </Link>
        </div>
        {!today.startsWith(month) && (
          <Link href="/wedding/calendar" className="rounded-full bg-[#f3f4f6] px-3 py-1.5 text-[13px] font-medium">
            오늘
          </Link>
        )}
      </header>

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
            const items = occurrences.filter((o) => o.start <= key && o.end >= key);
            const mark = marks.get(key);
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
                <span
                  className={`mx-auto grid h-6 w-6 place-items-center rounded-full text-[13px] ${
                    isToday ? "bg-[#ff9f1c] font-bold text-white" : dow === 0 ? "text-[#e2553f]" : dow === 6 ? "text-[#3a8ee6]" : ""
                  }`}
                >
                  {Number(key.slice(8))}
                </span>
                {mark && <span className="truncate px-0.5 text-[10px] leading-4 text-[#ff9f1c]">{mark[0]}</span>}
                {items.slice(0, mark ? 2 : 3).map((o) => (
                  <span
                    key={`${o.event.id}-${o.start}`}
                    className={`mt-0.5 rounded px-1 text-[10px] text-white ${
                      // 그날 일정이 하나뿐이면 이름이 다 보이도록 줄바꿈(칸 높이만큼)
                      items.length === 1
                        ? `break-all py-px leading-[13px] ${mark ? "line-clamp-3" : "line-clamp-4"}`
                        : "truncate leading-4"
                    }`}
                    style={{ background: o.event.color ?? ownerColor(o.event.ownerId, members) }}
                  >
                    {o.event.title}
                  </span>
                ))}
                {items.length > (mark ? 2 : 3) && (
                  <span className="text-center text-[10px] leading-3 text-[#999]">+{items.length - (mark ? 2 : 3)}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <section className="px-5 pb-32 pt-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[17px] font-bold">{formatLongDate(selected)}</h2>
          <button type="button" onClick={() => openNew(selected)} className="text-[14px] font-semibold text-[#ff9f1c]">
            + 일정
          </button>
        </div>
        {marks.get(selected)?.map((m) => (
          <div key={m} className="mb-2 rounded-2xl bg-[#fff1dc] px-4 py-3 text-[15px] font-medium text-[#b86e0c]">
            {m}
          </div>
        ))}
        {dayItems.length === 0 && !marks.get(selected) ? (
          <p className="rounded-2xl bg-[#f6f7f9] px-4 py-6 text-center text-[14px] text-[#999]">일정이 없어요</p>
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
      </section>

      <Fab label="일정 추가" onClick={() => openNew(selected)} />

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
              {(["start", "end"] as const).map((k) => (
                <div key={k} className="flex items-center gap-2 py-1.5">
                  <span className="w-11 shrink-0 whitespace-nowrap pl-1 text-[16px]">{k === "start" ? "시작" : "종료"}</span>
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
                    {Object.entries(REPEAT_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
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
