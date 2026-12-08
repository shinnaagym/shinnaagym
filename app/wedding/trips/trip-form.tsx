"use client";

import { addDays } from "@/lib/wedding/dates";
import { Label, inputCls } from "../ui";

export type TripDraft = { id?: number; title: string; destination: string; startDate: string; endDate: string; memo: string };

export function emptyTrip(today: string): TripDraft {
  return { title: "", destination: "", startDate: today, endDate: addDays(today, 2), memo: "" };
}

/** 여행 만들기/수정 시트의 입력 칸들 */
export function TripFields({ draft, onChange }: { draft: TripDraft; onChange: (d: TripDraft) => void }) {
  return (
    <>
      <Label>여행 이름</Label>
      <input
        className={inputCls}
        placeholder="예: 제주도 여행, 신혼여행"
        value={draft.title}
        maxLength={60}
        onChange={(e) => onChange({ ...draft, title: e.target.value })}
      />
      <Label>어디로</Label>
      <input
        className={inputCls}
        placeholder="예: 제주, 오사카"
        value={draft.destination}
        maxLength={60}
        onChange={(e) => onChange({ ...draft, destination: e.target.value })}
      />
      <Label>기간</Label>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <input
          type="date"
          className={inputCls}
          value={draft.startDate}
          onChange={(e) => {
            const startDate = e.target.value;
            onChange({ ...draft, startDate, endDate: draft.endDate < startDate ? startDate : draft.endDate });
          }}
        />
        <span className="text-[#aaa]">~</span>
        <input
          type="date"
          className={inputCls}
          value={draft.endDate}
          min={draft.startDate}
          onChange={(e) => onChange({ ...draft, endDate: e.target.value })}
        />
      </div>
      <Label>메모</Label>
      <textarea
        className={`${inputCls} min-h-24 resize-none`}
        placeholder="숙소, 항공편, 예약 번호 등"
        value={draft.memo}
        maxLength={1000}
        onChange={(e) => onChange({ ...draft, memo: e.target.value })}
      />
    </>
  );
}
