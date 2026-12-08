"use client";

import { useState } from "react";
import Link from "next/link";
import type { MemberRow } from "@/lib/db";

/** 오후 7시 이후처럼 자리가 없어 아직 등록(결제)하지 못한 사람들의 명단.
    초진 문진표 화면의 체크박스로 추가되거나, 여기서 이름·연락처만으로 바로
    추가할 수 있다(둘 다 같은 is_waitlisted 플래그를 쓴다). */
export function WaitlistSection({
  entries,
  onChanged,
}: {
  entries: MemberRow[];
  onChanged: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [availableTimes, setAvailableTimes] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  async function handleAdd() {
    if (!name.trim() || !phone.trim()) {
      setError("이름과 연락처를 입력해주세요.");
      return;
    }
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          availableTimes: availableTimes.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d.error ?? "추가에 실패했어요.");
        return;
      }
      setName("");
      setPhone("");
      setAvailableTimes("");
      onChanged();
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(id: number) {
    setRemovingId(id);
    try {
      await fetch(`/api/admin/members/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isWaitlisted: false }),
      });
      onChanged();
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="rounded-2xl border border-line/60 bg-white shadow-sm mb-6 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4"
      >
        <div className="flex items-center gap-2">
          <p className="font-display text-base">대기자 명단</p>
          <span className="rounded-full bg-coral/10 text-coral px-2.5 py-0.5 text-xs font-medium">
            {entries.length}명
          </span>
        </div>
        <span className="text-ink/30 text-sm">{expanded ? "접기 ▲" : "펼치기 ▼"}</span>
      </button>
      {expanded && (
        <div className="px-5 pb-5 border-t border-line/50 pt-4 space-y-3">
          <p className="text-xs text-ink/50 bg-bone/70 rounded-xl px-3.5 py-2.5 leading-relaxed">
            대기해주셔서 감사한 마음을 담아 혜택을 드려요: PT 10회 결제 시 +1회, 20회 +2회, 30회 +3회
            무료 증정.
          </p>
          {entries.length === 0 ? (
            <p className="text-sm text-ink/40">대기 중인 분이 없어요.</p>
          ) : (
            <div className="space-y-2">
              {entries.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between flex-wrap gap-2 rounded-xl border border-line/50 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {m.name} <span className="text-ink/40 font-normal">{m.phone}</span>
                    </p>
                    <p className="text-xs text-ink/50 mt-0.5">
                      {m.available_times || "가능한 시간 미입력"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/admin/members/${m.id}/intake`}
                      className="rounded-full border border-line px-3 py-1.5 text-xs hover:bg-bone transition"
                    >
                      초진 문진표
                    </Link>
                    <Link
                      href={`/admin/members/${m.id}/assessment`}
                      className="rounded-full border border-line px-3 py-1.5 text-xs hover:bg-bone transition"
                    >
                      평가지
                    </Link>
                    <button
                      type="button"
                      disabled={removingId === m.id}
                      onClick={() => handleRemove(m.id)}
                      className="rounded-full px-3 py-1.5 text-xs text-coral hover:opacity-70 disabled:opacity-50"
                    >
                      명단에서 제외
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-line/40">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="이름"
              className="rounded-full border border-line px-3.5 py-2 text-sm outline-none focus:border-coral w-28"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="연락처"
              className="rounded-full border border-line px-3.5 py-2 text-sm outline-none focus:border-coral w-36"
            />
            <input
              value={availableTimes}
              onChange={(e) => setAvailableTimes(e.target.value)}
              placeholder="PT 가능한 시간 (예: 평일 저녁 아무때나)"
              className="flex-1 min-w-[160px] rounded-full border border-line px-3.5 py-2 text-sm outline-none focus:border-coral"
            />
            <button
              type="button"
              disabled={adding}
              onClick={handleAdd}
              className="rounded-full bg-coral text-white px-4 py-2 text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
            >
              추가
            </button>
          </div>
          {error && <p className="text-sm text-coral">{error}</p>}
        </div>
      )}
    </div>
  );
}
