"use client";

// 캘린더 탭의 할일·습관 조각들: 목록 줄, + 버튼 메뉴, 만들기/수정 시트, 주간 띠.
import { addDays, weekday } from "@/lib/wedding/dates";
import { WEEKDAY_LABELS, weekdaysLabel } from "@/lib/wedding/habits";
import { EVENT_COLORS, type WeddingHabit, type WeddingMember, type WeddingTodo } from "@/lib/wedding/types";
import {
  DeleteButton,
  ErrorText,
  Label,
  Linkify,
  OwnerChips,
  PrimaryButton,
  Row,
  Sheet,
  Toggle,
  inputCls,
  ownerColor,
  ownerLabel,
} from "../ui";

export type TodoDraft = Omit<WeddingTodo, "id"> & { id?: number };
export type HabitDraft = Omit<WeddingHabit, "id" | "checks"> & { id?: number };

export function todoColor(t: Pick<WeddingTodo, "color" | "ownerId">, members: WeddingMember[]) {
  return t.color ?? ownerColor(t.ownerId, members);
}

/** 네모 체크박스(할일) */
export function CheckSquare({ done, color, size = 22 }: { done: boolean; color: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center transition"
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(2, size * 0.27),
        border: `${size < 14 ? 1.5 : 2}px solid ${color}`,
        background: done ? color : "transparent",
      }}
    >
      {done && (
        <svg viewBox="0 0 16 16" width={size * 0.65} height={size * 0.65} fill="none" stroke="white" strokeWidth="2.6">
          <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** 동그라미 체크(습관) */
export function CheckCircle({ done, color, size = 24 }: { done: boolean; color: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full border-2 transition"
      style={{ width: size, height: size, borderColor: color, background: done ? color : "transparent" }}
    >
      {done && (
        <svg viewBox="0 0 16 16" width={size * 0.6} height={size * 0.6} fill="none" stroke="white" strokeWidth="2.6">
          <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

export function TodoRow({
  todo,
  done,
  members,
  meId,
  onToggle,
  onOpen,
}: {
  todo: WeddingTodo;
  done: boolean;
  members: WeddingMember[];
  meId: number;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const c = todoColor(todo, members);
  return (
    <li className="flex items-start gap-1">
      <button type="button" onClick={onToggle} aria-label={done ? "완료 취소" : "완료"} className="p-2.5 pr-2">
        <CheckSquare done={done} color={c} />
      </button>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-2 py-2.5 text-left">
        <div className="min-w-0 flex-1">
          <div className={`break-words text-[16px] ${done ? "text-[#b0b3b8] line-through" : ""}`}>
            {todo.secret && (
              <span className="mr-1" title="비밀 할일 · 나만 보여요" aria-label="비밀 할일">
                🤫
              </span>
            )}
            {todo.title}
          </div>
          {todo.firstDate && (
            <div className="text-[12px] text-[#e2553f]/80">
              ↪ {Number(todo.firstDate.slice(5, 7))}/{Number(todo.firstDate.slice(8))}부터 미룬 할일
            </div>
          )}
          {todo.memo && (
            <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-[#999]">
              <Linkify text={todo.memo} />
            </p>
          )}
        </div>
        {todo.ownerId !== meId && (
          <span
            className="mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
            style={{ background: ownerColor(todo.ownerId, members) }}
          >
            {ownerLabel(todo.ownerId, members, meId)}
          </span>
        )}
      </button>
    </li>
  );
}

export function HabitRow({
  habit,
  done,
  streak,
  members,
  meId,
  onToggle,
  onOpen,
}: {
  habit: WeddingHabit;
  done: boolean;
  streak: number;
  members: WeddingMember[];
  meId: number;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const c = habit.color ?? ownerColor(habit.ownerId, members);
  return (
    <li className="flex items-center gap-1">
      <button type="button" onClick={onToggle} aria-label={done ? "체크 취소" : "체크"} className="p-2.5 pr-2">
        <CheckCircle done={done} color={c} />
      </button>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 text-left">
        <div className="min-w-0 flex-1">
          <div className={`break-words text-[16px] ${done ? "text-[#b0b3b8]" : ""}`}>{habit.title}</div>
          <div className="text-[12px] text-[#aaa]">
            {weekdaysLabel(habit.weekdays)}
            {streak > 1 && <span className="ml-1.5 font-semibold text-[#ff9f1c]">🔥 {streak}일 연속</span>}
          </div>
        </div>
        {habit.ownerId !== meId && (
          <span
            className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
            style={{ background: ownerColor(habit.ownerId, members) }}
          >
            {ownerLabel(habit.ownerId, members, meId)}
          </span>
        )}
      </button>
    </li>
  );
}

/** + 버튼을 누르면 아래에서 올라오는 "무엇을 만들까요" 메뉴 */
export function AddMenu({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (k: "event" | "todo" | "habit") => void }) {
  if (!open) return null;
  const items = [
    {
      k: "event" as const,
      label: "일정",
      icon: (
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="7" width="18" height="10" rx="2.5" />
        </svg>
      ),
    },
    {
      k: "todo" as const,
      label: "할일",
      icon: (
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8 12.5l2.7 2.5L16 9.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      k: "habit" as const,
      label: "습관",
      icon: (
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
        </svg>
      ),
    },
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label="추가하기"
        className="w-full max-w-md rounded-t-[28px] bg-white px-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-3 gap-y-6">
          {items.map((it) => (
            <button
              key={it.k}
              type="button"
              onClick={() => onPick(it.k)}
              className="flex flex-col items-center gap-2 rounded-2xl py-2 text-[#222] active:bg-[#f3f4f6]"
            >
              {it.icon}
              <span className="text-[16px] font-medium">{it.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ColorRow({ value, onChange }: { value: string | null; onChange: (c: string | null) => void }) {
  return (
    <Row icon="🎨" label="색상">
      <div className="flex flex-wrap justify-end gap-1.5">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`h-7 rounded-full bg-[#f1f2f4] px-2 text-[12px] text-[#888] ${value === null ? "ring-2 ring-[#333]" : ""}`}
        >
          기본
        </button>
        {EVENT_COLORS.slice(0, 5).map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`색 ${c}`}
            onClick={() => onChange(c)}
            className={`h-7 w-7 rounded-full ${value === c ? "ring-2 ring-offset-2 ring-[#333]" : ""}`}
            style={{ background: c }}
          />
        ))}
      </div>
    </Row>
  );
}

interface SheetProps<D> {
  draft: D | null;
  setDraft: (d: D | null) => void;
  members: WeddingMember[];
  meId: number;
  busy: boolean;
  error: string;
  onSave: () => void;
  onDelete: () => void;
}

export function TodoSheet({ draft, setDraft, members, meId, busy, error, onSave, onDelete }: SheetProps<TodoDraft>) {
  return (
    <Sheet open={!!draft} title={draft?.id ? "할일 수정하기" : "할일 만들기"} onClose={() => setDraft(null)}>
      {draft && (
        <>
          <Label>할일</Label>
          <input
            className={inputCls}
            placeholder="무엇을 해야 하나요?"
            value={draft.title}
            maxLength={100}
            autoFocus={!draft.id}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && draft.title.trim() && !e.nativeEvent.isComposing) onSave();
            }}
          />
          {!draft.secret && (
            <div className="mt-4">
              <OwnerChips value={draft.ownerId} onChange={(v) => setDraft({ ...draft, ownerId: v })} members={members} meId={meId} />
            </div>
          )}
          <div className="mt-6">
            <Row icon="🤫" label="비밀 할일 (나만 보기)">
              <Toggle
                label="비밀 할일"
                checked={draft.secret}
                onChange={(v) => setDraft({ ...draft, secret: v, ownerId: v ? meId : draft.ownerId })}
              />
            </Row>
            {draft.secret && (
              <p className="-mt-1 mb-2 rounded-xl bg-[#f4effd] px-3 py-2 text-[13px] leading-relaxed text-[#7a5bd6]">
                내 화면에만 보여요. 상대방 캘린더·위젯에 안 나오고 알림도 가지 않아요. 서프라이즈 준비에 써보세요 🎁
              </p>
            )}
            <Row icon="📅" label="날짜">
              <input
                type="date"
                aria-label="날짜"
                className="rounded-xl bg-[#f1f2f4] px-3 py-2.5 text-[15px]"
                value={draft.date}
                onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })}
              />
            </Row>
            <ColorRow value={draft.color} onChange={(c) => setDraft({ ...draft, color: c })} />
          </div>
          <Label>메모</Label>
          <textarea
            className={`${inputCls} min-h-20 resize-none`}
            placeholder="메모"
            value={draft.memo}
            maxLength={1000}
            onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
          />
          <ErrorText>{error}</ErrorText>
          <div className="mt-auto pt-8">
            <PrimaryButton disabled={busy || !draft.title.trim()} onClick={onSave}>
              {draft.id ? "할일을 수정할게요" : "할일을 만들게요"}
            </PrimaryButton>
            {draft.id && <DeleteButton busy={busy} onClick={onDelete} />}
          </div>
        </>
      )}
    </Sheet>
  );
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function HabitSheet({ draft, setDraft, members, meId, busy, error, onSave, onDelete }: SheetProps<HabitDraft>) {
  return (
    <Sheet open={!!draft} title={draft?.id ? "습관 수정하기" : "습관 만들기"} onClose={() => setDraft(null)}>
      {draft && (
        <>
          <Label>습관</Label>
          <input
            className={inputCls}
            placeholder="예: 물 2L 마시기, 스트레칭"
            value={draft.title}
            maxLength={100}
            autoFocus={!draft.id}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <div className="mt-4">
            <OwnerChips value={draft.ownerId} onChange={(v) => setDraft({ ...draft, ownerId: v })} members={members} meId={meId} />
          </div>
          <Label>하는 요일 · {weekdaysLabel(draft.weekdays) || "선택 안 함"}</Label>
          <div className="flex justify-between gap-1">
            {WEEKDAY_ORDER.map((d) => {
              const on = draft.weekdays.includes(String(d));
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      weekdays: on ? draft.weekdays.replace(String(d), "") : [...draft.weekdays, String(d)].sort().join(""),
                    })
                  }
                  className={`h-11 w-11 rounded-full text-[15px] font-medium transition ${
                    on ? "bg-[#ffb547] text-white" : "bg-[#f1f2f4] text-[#888]"
                  } ${d === 0 && !on ? "text-[#e2553f]" : ""}`}
                >
                  {WEEKDAY_LABELS[d]}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2">
            {[
              ["매일", "0123456"],
              ["평일", "12345"],
              ["주말", "06"],
            ].map(([l, v]) => (
              <button
                key={v}
                type="button"
                onClick={() => setDraft({ ...draft, weekdays: v })}
                className="rounded-full bg-[#f6f7f9] px-3 py-1.5 text-[13px] text-[#666]"
              >
                {l}
              </button>
            ))}
          </div>
          <div className="mt-6">
            <Row icon="🏁" label="시작">
              <input
                type="date"
                aria-label="시작 날짜"
                className="rounded-xl bg-[#f1f2f4] px-3 py-2.5 text-[15px]"
                value={draft.startDate}
                onChange={(e) => e.target.value && setDraft({ ...draft, startDate: e.target.value })}
              />
            </Row>
            <Row icon="⏳" label="종료 (선택)">
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label="종료 날짜"
                  className="rounded-xl bg-[#f1f2f4] px-3 py-2.5 text-[15px]"
                  value={draft.endDate ?? ""}
                  onChange={(e) => setDraft({ ...draft, endDate: e.target.value || null })}
                />
                {draft.endDate && (
                  <button type="button" onClick={() => setDraft({ ...draft, endDate: null })} className="text-[13px] text-[#999]">
                    없음
                  </button>
                )}
              </div>
            </Row>
            <ColorRow value={draft.color} onChange={(c) => setDraft({ ...draft, color: c })} />
          </div>
          <ErrorText>{error}</ErrorText>
          <div className="mt-auto pt-8">
            <PrimaryButton disabled={busy || !draft.title.trim() || !draft.weekdays} onClick={onSave}>
              {draft.id ? "습관을 수정할게요" : "습관을 만들게요"}
            </PrimaryButton>
            {draft.id && <DeleteButton busy={busy} onClick={onDelete} />}
          </div>
        </>
      )}
    </Sheet>
  );
}

/** 할일·습관 화면 위쪽의 한 주(일~토) 띠. 점은 그날 할 것이 남았다는 표시. */
export function WeekStrip({
  selected,
  today,
  onSelect,
  hasDot,
  onShift,
}: {
  selected: string;
  today: string;
  onSelect: (k: string) => void;
  hasDot: (k: string) => boolean;
  onShift: (dir: -1 | 1) => void;
}) {
  const start = addDays(selected, -weekday(selected));
  return (
    <div className="flex items-center px-1">
      <button type="button" onClick={() => onShift(-1)} aria-label="지난 주" className="px-1.5 text-2xl text-[#ccc]">
        ‹
      </button>
      <div className="grid flex-1 grid-cols-7 text-center">
        {Array.from({ length: 7 }, (_, i) => {
          const k = addDays(start, i);
          const sel = k === selected;
          const isToday = k === today;
          return (
            <button key={k} type="button" onClick={() => onSelect(k)} className="flex flex-col items-center gap-1 py-1">
              <span className={`text-[12px] ${i === 0 ? "text-[#e2553f]" : i === 6 ? "text-[#3a8ee6]" : "text-[#999]"}`}>
                {WEEKDAY_LABELS[i]}
              </span>
              <span
                className={`grid h-8 w-8 place-items-center rounded-full text-[15px] ${
                  sel ? "bg-[#ff9f1c] font-bold text-white" : isToday ? "font-bold text-[#ff9f1c]" : i === 0 ? "text-[#e2553f]" : ""
                }`}
              >
                {Number(k.slice(8))}
              </span>
              <span className={`h-1 w-1 rounded-full ${hasDot(k) ? "bg-[#c4c7cc]" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => onShift(1)} aria-label="다음 주" className="px-1.5 text-2xl text-[#ccc]">
        ›
      </button>
    </div>
  );
}
