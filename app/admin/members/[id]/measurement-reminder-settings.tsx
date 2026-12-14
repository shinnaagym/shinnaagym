"use client";

import { useState } from "react";

type CadenceType = "session" | "week" | "month";

const CADENCE_LABELS: Record<CadenceType, string> = {
  session: "회차",
  week: "주",
  month: "달",
};

export interface MeasurementReminderInitial {
  cadenceType: CadenceType;
  intervalCount: number;
  message: string;
  lastMeasuredAt: string | null;
}

/** 인바디·운동 기록을 주기적으로(PT 회차/주/달 기준) 재도록 코치에게 알리는
    설정 — 회원마다 하나씩. 여기서 설정해두면, 다음 PT 일지 작성 화면에 때가
    됐을 때 큰 배너로 뜬다(app/admin/members/[id]/pt-log/pt-log-form.tsx). */
export function MeasurementReminderSettings({
  memberId,
  initial,
}: {
  memberId: number;
  initial: MeasurementReminderInitial | null;
}) {
  const [enabled, setEnabled] = useState(initial != null);
  const [cadenceType, setCadenceType] = useState<CadenceType>(initial?.cadenceType ?? "month");
  const [intervalCount, setIntervalCount] = useState(String(initial?.intervalCount ?? 1));
  const [message, setMessage] = useState(initial?.message ?? "인바디 측정하고 사진 찍어주세요!");
  const [lastMeasuredAt, setLastMeasuredAt] = useState(initial?.lastMeasuredAt ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  async function handleSave() {
    const interval = Number(intervalCount);
    if (!Number.isInteger(interval) || interval <= 0) {
      setError("주기는 1 이상의 숫자로 입력해주세요.");
      return;
    }
    if (!message.trim()) {
      setError("알림 문구를 입력해주세요.");
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/admin/members/${memberId}/measurement-reminder`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cadenceType, intervalCount: interval, message: message.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "저장에 실패했어요.");
        return;
      }
      setSavedMsg("저장했어요.");
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDisable() {
    if (!confirm("측정 알림을 끌까요? 설정했던 주기·문구가 사라져요.")) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/members/${memberId}/measurement-reminder`, { method: "DELETE" });
      if (!res.ok) {
        setError("끄지 못했어요.");
        return;
      }
      setEnabled(false);
      setLastMeasuredAt(null);
      setSavedMsg(null);
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line/60 bg-white shadow-sm px-5 py-4 mb-6">
      <div className="flex items-center justify-between mb-3 gap-2">
        <p className="font-display text-base">📏 측정 알림</p>
        {enabled ? (
          <button
            type="button"
            onClick={handleDisable}
            disabled={saving}
            className="shrink-0 text-xs text-ink/40 hover:text-coral transition disabled:opacity-40"
          >
            알림 끄기
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setEnabled(true)}
            className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs text-ink/60 hover:border-coral hover:text-coral transition"
          >
            + 알림 추가
          </button>
        )}
      </div>

      {enabled && (
        <div className="space-y-3">
          <p className="text-xs text-ink/50">
            아래 주기가 되면 다음 PT 일지 작성 화면에 알림 문구가 크게 떠요. PT 일지에서
            &quot;오늘 측정함&quot;을 체크하면 거기서부터 다시 주기를 세요.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={intervalCount}
              onChange={(e) => setIntervalCount(e.target.value)}
              className="w-20 rounded-lg border border-line px-2.5 py-1.5 text-sm outline-none focus:border-coral"
            />
            <select
              value={cadenceType}
              onChange={(e) => setCadenceType(e.target.value as CadenceType)}
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm outline-none focus:border-coral"
            >
              {(Object.keys(CADENCE_LABELS) as CadenceType[]).map((key) => (
                <option key={key} value={key}>
                  {CADENCE_LABELS[key]}마다
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            placeholder="예: 인바디 측정하고 사진 찍어주세요!"
            className="w-full rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-coral resize-y"
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-ink/40">
              {lastMeasuredAt ? `마지막 측정일 ${lastMeasuredAt}` : "아직 측정 기록이 없어요."}
            </p>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="shrink-0 rounded-full bg-ink text-white px-4 py-1.5 text-sm hover:bg-coral transition disabled:opacity-40"
            >
              {saving ? "저장 중..." : "저장"}
            </button>
          </div>
          {error && <p className="text-sm text-coral">{error}</p>}
          {savedMsg && !error && <p className="text-sm text-sage">{savedMsg}</p>}
        </div>
      )}
    </div>
  );
}
