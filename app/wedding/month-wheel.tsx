"use client";

import { useEffect, useRef, useState } from "react";
import { PrimaryButton, Sheet } from "./ui";

const ITEM = 44;
const VISIBLE = 5;

/** 아이폰 다이얼처럼 손가락으로 굴려서 고르는 세로 휠 한 줄. */
function Wheel({ items, index, onChange, label }: { items: string[]; index: number; onChange: (i: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 처음 열릴 때 선택된 값으로 스크롤해둔다.
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = index * ITEM;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM)));
    if (i !== index) onChange(i);
    if (timer.current) clearTimeout(timer.current);
    // 손을 뗀 뒤 정확히 가운데에 맞춘다(스냅을 지원하지 않는 브라우저 대비).
    timer.current = setTimeout(() => el.scrollTo({ top: i * ITEM, behavior: "smooth" }), 120);
  }

  return (
    <div
      ref={ref}
      onScroll={onScroll}
      aria-label={label}
      className="relative flex-1 snap-y snap-mandatory overflow-y-scroll [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ height: ITEM * VISIBLE, paddingBlock: ITEM * ((VISIBLE - 1) / 2) }}
    >
      {items.map((t, i) => (
        <button
          key={t}
          type="button"
          onClick={() => ref.current?.scrollTo({ top: i * ITEM, behavior: "smooth" })}
          className={`block w-full snap-center text-center transition-[color,font-size] ${
            i === index ? "text-[22px] font-bold text-[#222]" : "text-[18px] text-[#bbb]"
          }`}
          style={{ height: ITEM }}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** 년·월 다이얼. month는 "YYYY-MM". */
export function MonthWheelSheet({
  open,
  month,
  today,
  onClose,
  onPick,
}: {
  open: boolean;
  month: string;
  today: string;
  onClose: () => void;
  onPick: (month: string) => void;
}) {
  return (
    <Sheet open={open} title="날짜 이동" onClose={onClose}>
      {/* 열 때마다 새로 그려서 현재 보고 있는 달에서 시작한다. */}
      {open && <Picker month={month} today={today} onPick={onPick} />}
    </Sheet>
  );
}

function Picker({ month, today, onPick }: { month: string; today: string; onPick: (month: string) => void }) {
  const thisYear = Number(today.slice(0, 4));
  const start = Math.min(thisYear - 10, Number(month.slice(0, 4)));
  const end = Math.max(thisYear + 30, Number(month.slice(0, 4)));
  const years = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const [y, setY] = useState(years.indexOf(Number(month.slice(0, 4))));
  const [m, setM] = useState(Number(month.slice(5)) - 1);
  const picked = `${years[y]}-${String(m + 1).padStart(2, "0")}`;

  return (
    <>
      <div className="relative mt-2 flex select-none">
        <div
          className="pointer-events-none absolute inset-x-0 rounded-xl bg-[#f3f4f6]"
          style={{ top: ITEM * ((VISIBLE - 1) / 2), height: ITEM }}
        />
        <div className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(#fff,rgba(255,255,255,0)_35%,rgba(255,255,255,0)_65%,#fff)]" />
        <div className="relative flex flex-1">
          <Wheel label="년도" items={years.map((v) => `${v}년`)} index={y} onChange={setY} />
          <Wheel label="월" items={Array.from({ length: 12 }, (_, i) => `${i + 1}월`)} index={m} onChange={setM} />
        </div>
      </div>
      <div className="mt-auto flex gap-2 pt-8">
        {!today.startsWith(picked) && (
          <button
            type="button"
            onClick={() => onPick(today.slice(0, 7))}
            className="rounded-2xl bg-[#f3f4f6] px-5 text-[16px] font-medium text-[#555]"
          >
            오늘
          </button>
        )}
        <div className="flex-1">
          <PrimaryButton onClick={() => onPick(picked)}>
            {years[y]}년 {m + 1}월로 이동
          </PrimaryButton>
        </div>
      </div>
    </>
  );
}
