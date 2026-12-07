"use client";

import { useState } from "react";

/** 초진 문진표에서 "이 분을 대기자 명단에 넣을지"를 바로 체크할 수 있게 한다.
    문진표 본문 저장과는 별개로 그 자리에서 바로 저장된다. */
export function WaitlistToggle({
  memberId,
  initialWaitlisted,
  initialAvailableTimes,
}: {
  memberId: number;
  initialWaitlisted: boolean;
  initialAvailableTimes: string;
}) {
  const [waitlisted, setWaitlisted] = useState(initialWaitlisted);
  const [availableTimes, setAvailableTimes] = useState(initialAvailableTimes);
  const [savedWaitlisted, setSavedWaitlisted] = useState(initialWaitlisted);
  const [savedAvailableTimes, setSavedAvailableTimes] = useState(initialAvailableTimes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = waitlisted !== savedWaitlisted || availableTimes !== savedAvailableTimes;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isWaitlisted: waitlisted, availableTimes }),
      });
      if (!res.ok) {
        setError("저장에 실패했어요.");
        return;
      }
      setSavedWaitlisted(waitlisted);
      setSavedAvailableTimes(availableTimes);
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-white px-5 py-4 mb-4">
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={waitlisted}
          onChange={(e) => setWaitlisted(e.target.checked)}
          className="h-4 w-4 accent-coral"
        />
        <span className="font-medium text-sm">대기자 명단에 추가</span>
      </label>
      <p className="text-xs text-ink/40 mt-1 mb-3">
        지금 바로 등록할 자리가 없을 때 체크해두면 회원 관리의 &ldquo;대기자 명단&rdquo;에
        표시돼요. 결제로 정식 등록되면 자동으로 명단에서 빠져요.
      </p>
      {waitlisted && (
        <input
          value={availableTimes}
          onChange={(e) => setAvailableTimes(e.target.value)}
          placeholder="PT 가능한 시간 (예: 평일 저녁 아무때나)"
          className="w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral mb-3"
        />
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="rounded-full bg-ink text-white px-4 py-1.5 text-sm hover:bg-coral transition disabled:opacity-40"
        >
          {saving ? "저장 중..." : "저장"}
        </button>
        {error && <p className="text-sm text-coral">{error}</p>}
      </div>
    </div>
  );
}
