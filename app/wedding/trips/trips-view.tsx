"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ddayLabel, diffDays, formatDotDate } from "@/lib/wedding/dates";
import type { WeddingTrip } from "@/lib/wedding/types";
import { ErrorText, Fab, PageHeader, PrimaryButton, Sheet, api, useMutate } from "../ui";
import { TripFields, emptyTrip, type TripDraft } from "./trip-form";

export function tripStatus(trip: WeddingTrip, today: string): { label: string; tone: "now" | "soon" | "past" } {
  if (today > trip.endDate) return { label: "다녀왔어요", tone: "past" };
  if (today >= trip.startDate) return { label: `여행 ${diffDays(trip.startDate, today) + 1}일차`, tone: "now" };
  return { label: ddayLabel(trip.startDate, today), tone: "soon" };
}

export function tripPeriod(trip: { startDate: string; endDate: string }): string {
  const nights = diffDays(trip.startDate, trip.endDate);
  const range = `${formatDotDate(trip.startDate)} ~ ${formatDotDate(trip.endDate).slice(trip.startDate.slice(0, 4) === trip.endDate.slice(0, 4) ? 6 : 0)}`;
  return `${range} · ${nights === 0 ? "당일" : `${nights}박 ${nights + 1}일`}`;
}

export function TripsView({ trips, today }: { trips: WeddingTrip[]; today: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [showPast, setShowPast] = useState(false);
  const { busy, error, setError, run } = useMutate();

  const upcoming = trips.filter((t) => t.endDate >= today);
  const past = trips.filter((t) => t.endDate < today).reverse();

  async function save() {
    if (!draft) return;
    let id = 0;
    const ok = await run(async () => {
      id = (await api<{ id: number }>("POST", "/api/wedding/trips", draft)).id;
    });
    if (ok) {
      setDraft(null);
      router.push(`/wedding/trips/${id}`);
    }
  }

  return (
    <>
      <PageHeader title="여행" sub="함께 갈 여행의 일정과 준비물을 정리해요" />
      <div className="space-y-3 px-5 pb-32 pt-3">
        {upcoming.length === 0 && (
          <button
            type="button"
            onClick={() => {
              setError("");
              setDraft(emptyTrip(today));
            }}
            className="block w-full rounded-3xl border-2 border-dashed border-[#ffd59a] px-6 py-8 text-center text-[15px] text-[#c27b17]"
          >
            ✈️ 다음 여행 계획을 만들어보세요
          </button>
        )}
        {upcoming.map((t) => (
          <TripCard key={t.id} trip={t} today={today} />
        ))}
        {past.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setShowPast(!showPast)}
              className="w-full rounded-2xl bg-[#f6f7f9] py-2.5 text-[13px] text-[#888]"
            >
              {showPast ? "다녀온 여행 접기 ▲" : `다녀온 여행 ${past.length}개 보기 ▼`}
            </button>
            {showPast && past.map((t) => <TripCard key={t.id} trip={t} today={today} />)}
          </>
        )}
      </div>

      <Fab
        label="여행 추가"
        onClick={() => {
          setError("");
          setDraft(emptyTrip(today));
        }}
      />

      <Sheet open={!!draft} title="여행 만들기" onClose={() => setDraft(null)}>
        {draft && (
          <>
            <TripFields draft={draft} onChange={setDraft} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !draft.title.trim()} onClick={save}>
                여행을 만들게요
              </PrimaryButton>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

function TripCard({ trip, today }: { trip: WeddingTrip; today: string }) {
  const s = tripStatus(trip, today);
  const pct = trip.itemCount ? Math.round((trip.checkedCount / trip.itemCount) * 100) : 0;
  return (
    <Link
      href={`/wedding/trips/${trip.id}`}
      className={`block rounded-3xl px-6 py-5 ${s.tone === "past" ? "bg-[#f4f5f7] opacity-60" : "bg-[#eaf5fd]"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[19px] font-bold">✈️ {trip.title}</div>
          {trip.destination && <div className="mt-0.5 text-[14px] text-[#666]">📍 {trip.destination}</div>}
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold ${
            s.tone === "now" ? "bg-[#ff9f1c] text-white" : s.tone === "soon" ? "bg-white text-[#3a8ee6]" : "bg-white text-[#999]"
          }`}
        >
          {s.label}
        </span>
      </div>
      <div className="mt-2 text-[14px] text-[#888]">{tripPeriod(trip)}</div>
      {trip.itemCount > 0 && (
        <div className="mt-3 flex items-center gap-2 text-[12px] text-[#888]">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-[#4cd070]" style={{ width: `${pct}%` }} />
          </div>
          준비물 {trip.checkedCount}/{trip.itemCount}
        </div>
      )}
    </Link>
  );
}
