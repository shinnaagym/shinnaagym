"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays, diffDays, formatTime, weekdayLabel } from "@/lib/wedding/dates";
import type { WeddingMember, WeddingTrip, WeddingTripItem, WeddingTripPlan } from "@/lib/wedding/types";
import {
  CardButton,
  DeleteButton,
  ErrorText,
  Fab,
  Label,
  Linkify,
  OwnerChips,
  PrimaryButton,
  Sheet,
  api,
  inputCls,
  ownerColor,
  ownerLabel,
  useMutate,
} from "../../ui";
import { TripFields, type TripDraft } from "../trip-form";
import { tripPeriod, tripStatus } from "../trips-view";

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  trip: WeddingTrip;
  plans: WeddingTripPlan[];
  items: WeddingTripItem[];
  today: string;
}

type PlanDraft = { id?: number; day: string; time: string; title: string; place: string; memo: string };

const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}(${weekdayLabel(d)})`;

export function TripView({ me, members, trip, plans, items, today }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"plan" | "items">("plan");
  const [plan, setPlan] = useState<PlanDraft | null>(null);
  const [edit, setEdit] = useState<TripDraft | null>(null);
  const { busy, error, setError, run } = useMutate();

  const days = Array.from({ length: diffDays(trip.startDate, trip.endDate) + 1 }, (_, i) => addDays(trip.startDate, i));
  // 여행 기간을 줄였을 때 범위 밖으로 밀려난 일정도 잃어버리지 않게 따로 보여준다.
  const outside = plans.filter((p) => p.day < trip.startDate || p.day > trip.endDate);
  const status = tripStatus(trip, today);

  function newPlan(day: string) {
    setError("");
    setPlan({ day, time: "", title: "", place: "", memo: "" });
  }

  async function savePlan() {
    if (!plan) return;
    const body = { ...plan, tripId: trip.id, time: plan.time || null };
    const ok = await run(() =>
      plan.id ? api("PUT", "/api/wedding/trip-plans", body) : api("POST", "/api/wedding/trip-plans", body),
    );
    if (ok) setPlan(null);
  }

  async function saveTrip() {
    if (!edit) return;
    if (await run(() => api("PUT", "/api/wedding/trips", { ...edit, id: trip.id }))) setEdit(null);
  }

  return (
    <>
      <header className="px-5 pb-2 pt-5">
        <div className="flex items-center justify-between">
          <Link href="/wedding/trips" className="-ml-1 px-1 text-[15px] text-[#999]">
            ‹ 여행 목록
          </Link>
          <button
            type="button"
            onClick={() => {
              setError("");
              setEdit({ title: trip.title, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate, memo: trip.memo });
            }}
            className="rounded-full bg-[#f3f4f6] px-3 py-1 text-[13px]"
          >
            여행 수정
          </button>
        </div>
        <div className="mt-3 flex items-start justify-between gap-3">
          <h1 className="min-w-0 text-[26px] font-bold leading-tight tracking-tight">✈️ {trip.title}</h1>
          <span className="mt-1 shrink-0 rounded-full bg-[#eaf5fd] px-3 py-1 text-[13px] font-bold text-[#3a8ee6]">{status.label}</span>
        </div>
        <div className="mt-1 text-[14px] text-[#777]">
          {trip.destination && <>📍 {trip.destination} · </>}
          {tripPeriod(trip)}
        </div>
        {trip.memo && (
          <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-[#f6f7f9] px-4 py-3 text-[14px] text-[#555]">
            <Linkify text={trip.memo} />
          </p>
        )}
      </header>

      <div className="mx-5 mt-2 grid grid-cols-2 rounded-2xl bg-[#f3f4f6] p-1 text-[15px]">
        {(
          [
            ["plan", "🗓️ 일정"],
            ["items", `🎒 준비물 ${items.length ? `${items.filter((i) => i.checked).length}/${items.length}` : ""}`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-xl py-2 ${tab === k ? "bg-white font-semibold shadow-sm" : "text-[#888]"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "plan" ? (
        <div className="space-y-5 px-5 pb-32 pt-4">
          {[...days.map((d, i) => ({ key: d, title: `${i + 1}일차`, day: d })), ...(outside.length ? [{ key: "out", title: "기간 밖 일정", day: "" }] : [])].map(
            (g) => {
              const list = g.day ? plans.filter((p) => p.day === g.day) : outside;
              return (
                <section key={g.key}>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-[16px] font-bold">
                      {g.title} {g.day && <span className="ml-1 text-[14px] font-medium text-[#999]">{shortDate(g.day)}</span>}
                    </h2>
                    {g.day && (
                      <button type="button" onClick={() => newPlan(g.day)} className="text-[14px] font-semibold text-[#ff9f1c]">
                        + 추가
                      </button>
                    )}
                  </div>
                  {list.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => newPlan(g.day)}
                      className="w-full rounded-2xl border border-dashed border-[#e3e4e7] py-3 text-[13px] text-[#bbb]"
                    >
                      아직 일정이 없어요
                    </button>
                  ) : (
                    <ol className="relative space-y-2 border-l-2 border-[#d9ecfb] pl-4">
                      {list.map((p) => (
                        <li key={p.id}>
                          <CardButton
                            onClick={() => {
                              setError("");
                              setPlan({ id: p.id, day: p.day, time: p.time ?? "", title: p.title, place: p.place, memo: p.memo });
                            }}
                            className="relative w-full rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left"
                          >
                            <span className="absolute -left-[1.4rem] top-4 h-2.5 w-2.5 rounded-full bg-[#7cc8f2]" />
                            <div className="text-[12px] font-semibold text-[#3a8ee6]">
                              {!g.day && `${shortDate(p.day)} `}
                              {p.time ? formatTime(p.time) : "시간 미정"}
                            </div>
                            <div className="text-[15px] font-medium">{p.title}</div>
                            {p.place && (
                              <div className="break-words text-[13px] text-[#888]">
                                📍 <Linkify text={p.place} />
                              </div>
                            )}
                            {p.memo && (
                              <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[#666]">
                                <Linkify text={p.memo} />
                              </p>
                            )}
                          </CardButton>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              );
            },
          )}
          <Fab label="일정 추가" onClick={() => newPlan(today >= trip.startDate && today <= trip.endDate ? today : trip.startDate)} />
        </div>
      ) : (
        <Checklist me={me} members={members} tripId={trip.id} items={items} />
      )}

      <Sheet open={!!plan} title={plan?.id ? "일정 수정하기" : "여행 일정 추가"} onClose={() => setPlan(null)}>
        {plan && (
          <>
            <Label>날짜</Label>
            <div className="flex flex-wrap gap-2">
              {days.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setPlan({ ...plan, day: d })}
                  className={`rounded-full px-4 py-2 text-[14px] ${plan.day === d ? "bg-[#ffb547] font-semibold text-white" : "bg-[#f3f4f6] text-[#666]"}`}
                >
                  {i + 1}일차 · {shortDate(d)}
                </button>
              ))}
            </div>
            <Label>시간 (선택)</Label>
            <div className="flex items-center gap-2">
              <input type="time" className={inputCls} value={plan.time} onChange={(e) => setPlan({ ...plan, time: e.target.value })} />
              {plan.time && (
                <button type="button" onClick={() => setPlan({ ...plan, time: "" })} className="shrink-0 px-2 text-[14px] text-[#999]">
                  지우기
                </button>
              )}
            </div>
            <Label>할 일</Label>
            <input
              className={inputCls}
              placeholder="예: 공항 도착, 점심, 숙소 체크인"
              value={plan.title}
              maxLength={100}
              onChange={(e) => setPlan({ ...plan, title: e.target.value })}
            />
            <Label>장소 (선택)</Label>
            <input
              className={inputCls}
              placeholder="예: 협재해변, 우진해장국"
              value={plan.place}
              maxLength={100}
              onChange={(e) => setPlan({ ...plan, place: e.target.value })}
            />
            <Label>메모</Label>
            <textarea
              className={`${inputCls} min-h-24 resize-none`}
              placeholder="예약 번호, 가격, 주소 등"
              value={plan.memo}
              maxLength={1000}
              onChange={(e) => setPlan({ ...plan, memo: e.target.value })}
            />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !plan.title.trim()} onClick={savePlan}>
                {plan.id ? "수정할게요" : "추가할게요"}
              </PrimaryButton>
              {plan.id && (
                <DeleteButton
                  busy={busy}
                  onClick={async () => {
                    if (await run(() => api("DELETE", `/api/wedding/trip-plans?id=${plan.id}`))) setPlan(null);
                  }}
                />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!edit} title="여행 수정하기" onClose={() => setEdit(null)}>
        {edit && (
          <>
            <TripFields draft={edit} onChange={setEdit} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !edit.title.trim()} onClick={saveTrip}>
                수정할게요
              </PrimaryButton>
              <DeleteButton
                busy={busy}
                onClick={async () => {
                  if (await run(() => api("DELETE", `/api/wedding/trips?id=${trip.id}`))) router.replace("/wedding/trips");
                }}
              />
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

function Checklist({ me, members, tripId, items }: { me: WeddingMember; members: WeddingMember[]; tripId: number; items: WeddingTripItem[] }) {
  const [name, setName] = useState("");
  const [ownerId, setOwnerId] = useState<number | null>(null);
  const { busy, error, run } = useMutate();
  const done = items.filter((i) => i.checked).length;

  async function add() {
    const n = name.trim();
    if (!n) return;
    if (await run(() => api("POST", "/api/wedding/trip-items", { tripId, name: n, ownerId }))) setName("");
  }

  // 우리 → 나 → 상대 순서로 묶어서 보여준다.
  const groups: (number | null)[] = [null, me.id, ...members.filter((m) => m.id !== me.id).map((m) => m.id)];

  return (
    <div className="px-5 pb-32 pt-4">
      <form
        className="rounded-3xl bg-[#f6f7f9] p-4"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div className="flex gap-2">
          <input
            className={`${inputCls} bg-white`}
            placeholder="챙길 것 (예: 여권, 충전기)"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="shrink-0 rounded-2xl bg-[#ffb547] px-4 text-[15px] font-semibold text-white disabled:opacity-50"
          >
            추가
          </button>
        </div>
        <div className="mt-3 text-[13px] text-[#888]">누가 챙길까요?</div>
        <div className="mt-2 scale-90 origin-left">
          <OwnerChips value={ownerId} onChange={setOwnerId} members={members} meId={me.id} />
        </div>
      </form>
      <ErrorText>{error}</ErrorText>

      {items.length > 0 && (
        <div className="mt-4 flex items-center gap-2 text-[13px] text-[#888]">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#f0f1f3]">
            <div className="h-full rounded-full bg-[#4cd070] transition-all" style={{ width: `${Math.round((done / items.length) * 100)}%` }} />
          </div>
          {done}/{items.length} 챙겼어요
        </div>
      )}

      {items.length === 0 ? (
        <p className="mt-6 text-center text-[14px] text-[#aaa]">아직 준비물이 없어요. 위에서 하나씩 추가해보세요 🎒</p>
      ) : (
        groups.map((g) => {
          const list = items.filter((i) => i.ownerId === g).sort((a, b) => Number(a.checked) - Number(b.checked) || a.id - b.id);
          if (list.length === 0) return null;
          return (
            <section key={String(g)} className="mt-5">
              <h3 className="mb-2 flex items-center gap-2 text-[15px] font-bold">
                <span className="h-3 w-3 rounded-full" style={{ background: ownerColor(g, members) }} />
                {ownerLabel(g, members, me.id)}
                <span className="text-[13px] font-normal text-[#aaa]">
                  {list.filter((i) => i.checked).length}/{list.length}
                </span>
              </h3>
              <ul className="space-y-1.5">
                {list.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={i.checked}
                      aria-label={i.name}
                      disabled={busy}
                      onClick={() => run(() => api("PUT", "/api/wedding/trip-items", { ...i, checked: !i.checked }))}
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 text-[14px] font-bold text-white ${
                        i.checked ? "border-[#4cd070] bg-[#4cd070]" : "border-[#d0d3d8] bg-white"
                      }`}
                    >
                      {i.checked && "✓"}
                    </button>
                    <span className={`min-w-0 flex-1 break-words text-[15px] ${i.checked ? "text-[#aaa] line-through" : ""}`}>{i.name}</span>
                    <button
                      type="button"
                      aria-label={`${i.name} 삭제`}
                      onClick={() => run(() => api("DELETE", `/api/wedding/trip-items?id=${i.id}`))}
                      className="shrink-0 px-1 text-[18px] leading-none text-[#c5c8cd]"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
