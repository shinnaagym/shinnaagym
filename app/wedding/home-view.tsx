"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ddayLabel,
  formatDotDate,
  formatLongDate,
  formatTime,
  nextYearlyOccurrence,
  weekdayLabel,
  type EventOccurrence,
} from "@/lib/wedding/dates";
import { EVENT_COLORS, type WeddingDday, type WeddingMember, type WeddingSettings } from "@/lib/wedding/types";
import {
  DeleteButton,
  ErrorText,
  Fab,
  Label,
  PrimaryButton,
  Row,
  Sheet,
  Toggle,
  api,
  inputCls,
  ownerColor,
  ownerLabel,
  useMutate,
} from "./ui";

const EMOJIS = ["💍", "💒", "🎂", "💕", "✈️", "🏠", "🎉", "📌", "👰", "🤵"];

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  today: string;
  settings: WeddingSettings;
  ddays: WeddingDday[];
  upcoming: EventOccurrence[];
}

type Draft = { id?: number; title: string; date: string; emoji: string; color: string; pinned: boolean; yearly: boolean };

export function HomeView({ me, members, today, settings, ddays, upcoming }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const { busy, error, setError, run } = useMutate();

  const cards = ddays
    .map((d) => ({ ...d, target: d.yearly ? nextYearlyOccurrence(d.date, today) : d.date }))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.target.localeCompare(b.target));

  async function save() {
    if (!draft) return;
    const ok = await run(() =>
      draft.id ? api("PUT", "/api/wedding/ddays", draft) : api("POST", "/api/wedding/ddays", draft),
    );
    if (ok) setDraft(null);
  }

  return (
    <>
      <header className="flex items-center justify-between px-5 pb-1 pt-7">
        <h1 className="text-[28px] font-bold tracking-tight">디데이</h1>
        <span className="rounded-full bg-[#ffb547] px-3 py-1 text-[13px] font-semibold text-white">
          {me.name}님 💕
        </span>
      </header>
      <p className="px-6 pb-3 pt-3 text-[17px] font-semibold text-[#333]">{formatLongDate(today)}</p>

      <div className="space-y-3 px-5">
        {settings.startDate && (
          <div className="rounded-3xl bg-[#f4f5f7] px-6 py-5">
            <div className="text-[30px] font-bold text-[#ff9f1c]">
              {ddayLabel(settings.startDate, today, true)} <span className="text-xl">📌</span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[16px]">
              <span className="font-medium">우리의 첫 시작</span>
              <span className="text-[#999]">{formatDotDate(settings.startDate)}</span>
            </div>
          </div>
        )}
        {settings.weddingDate && (
          <div className="rounded-3xl bg-[#fff1dc] px-6 py-5">
            <div className="text-[30px] font-bold text-[#ff9f1c]">{ddayLabel(settings.weddingDate, today)}</div>
            <div className="mt-2 flex items-center justify-between text-[16px]">
              <span className="font-medium">💒 우리의 결혼식</span>
              <span className="text-[#999]">{formatDotDate(settings.weddingDate)}</span>
            </div>
          </div>
        )}
        {!settings.startDate && !settings.weddingDate && (
          <Link href="/wedding/my" className="block rounded-3xl border-2 border-dashed border-[#ffd59a] px-6 py-5 text-[15px] text-[#c27b17]">
            💡 마이 탭에서 <b>결혼식 날짜</b>와 <b>처음 만난 날</b>을 정해보세요
          </Link>
        )}

        {cards.length > 0 && <div className="!my-4 h-px bg-[#f0f0f0]" />}
        {cards.map((d) => (
          <div key={d.id} className="rounded-3xl px-6 py-5" style={{ background: `${d.color}2b` }}>
            <div className="flex items-start justify-between">
              <div className="text-[30px] font-bold text-[#ff9f1c]">
                {ddayLabel(d.target, today)} {d.pinned && <span className="text-xl">📌</span>}
              </div>
              <button
                type="button"
                aria-label={`${d.title} 수정`}
                onClick={() => {
                  setError("");
                  setDraft({ ...d });
                }}
                className="px-1 py-2 text-2xl leading-none tracking-tighter text-[#333]"
              >
                •••
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between text-[16px]">
              <span className="font-medium">
                {d.emoji} {d.title}
              </span>
              <span className="text-[#999]">{formatDotDate(d.target)}</span>
            </div>
          </div>
        ))}
      </div>

      <section className="px-5 pb-4 pt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[18px] font-bold">다가오는 일정</h2>
          <Link href="/wedding/calendar" className="text-[14px] text-[#999]">
            캘린더 ›
          </Link>
        </div>
        {upcoming.length === 0 ? (
          <p className="rounded-2xl bg-[#f6f7f9] px-4 py-5 text-center text-[14px] text-[#999]">
            30일 안에 잡힌 일정이 없어요
          </p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((o) => (
              <li key={`${o.event.id}-${o.start}`} className="flex items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3">
                <span
                  className="h-9 w-1.5 shrink-0 rounded-full"
                  style={{ background: o.event.color ?? ownerColor(o.event.ownerId, members) }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">{o.event.title}</div>
                  <div className="text-[13px] text-[#888]">
                    {Number(o.start.slice(5, 7))}/{Number(o.start.slice(8))}({weekdayLabel(o.start)}){" "}
                    {o.event.allDay ? "하루종일" : formatTime(o.event.startTime!)} · {ownerLabel(o.event.ownerId, members, me.id)}
                  </div>
                </div>
                <span className="text-[13px] font-semibold text-[#ff9f1c]">{ddayLabel(o.start, today)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Fab
        label="디데이 추가"
        onClick={() => {
          setError("");
          setDraft({ title: "", date: today, emoji: "💕", color: EVENT_COLORS[0], pinned: false, yearly: false });
        }}
      />

      <Sheet open={!!draft} title={draft?.id ? "디데이 수정하기" : "디데이 만들기"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Label>이름</Label>
            <input
              className={inputCls}
              placeholder="예: 수댕의 생일, 상견례"
              value={draft.title}
              maxLength={60}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
            <Label>아이콘</Label>
            <div className="flex flex-wrap gap-2">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setDraft({ ...draft, emoji: e })}
                  className={`h-11 w-11 rounded-full text-xl ${draft.emoji === e ? "bg-[#ffe2b3] ring-2 ring-[#ffb547]" : "bg-[#f3f4f6]"}`}
                >
                  {e}
                </button>
              ))}
            </div>
            <Label>날짜</Label>
            <input
              type="date"
              className={inputCls}
              value={draft.date}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            />
            <div className="mt-4 divide-y divide-[#f2f2f2]">
              <Row icon="🔁" label="매년 반복 (생일·기념일)">
                <Toggle label="매년 반복" checked={draft.yearly} onChange={(v) => setDraft({ ...draft, yearly: v })} />
              </Row>
              <Row icon="📌" label="맨 위에 고정">
                <Toggle label="고정" checked={draft.pinned} onChange={(v) => setDraft({ ...draft, pinned: v })} />
              </Row>
              <Row icon="🎨" label="색상">
                <div className="flex gap-1.5">
                  {EVENT_COLORS.map((c) => (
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
            </div>
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !draft.title.trim()} onClick={save}>
                {draft.id ? "수정할게요" : "디데이를 만들게요"}
              </PrimaryButton>
              {draft.id && (
                <DeleteButton
                  busy={busy}
                  onClick={async () => {
                    if (await run(() => api("DELETE", `/api/wedding/ddays?id=${draft.id}`))) setDraft(null);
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
